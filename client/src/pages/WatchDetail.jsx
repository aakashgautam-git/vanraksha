import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { watchApi } from '../api/index.js';
import { SeverityBadge, StatusBadge } from '../components/Badges.jsx';
import { ErrorMessage, Notice, Spinner } from '../components/Feedback.jsx';
import { FACTOR_ICONS, Icon } from '../components/Icon.jsx';
import { SatellitePanel } from '../components/SatellitePanel.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { CATEGORY_MAP, labelFor, SEVERITY_COLORS } from '../utils/constants.js';
import { formatDate, formatDateTime, timeAgo } from '../utils/format.js';
import { formatLatLng } from '../utils/imagery.js';

const SOURCE_INFO = {
  sentinel2: { label: 'Optical imagery (10 m)', provider: 'Sentinel-2 L2A · Planetary Computer', icon: 'satellite' },
  sentinel1: { label: 'Radar (through cloud)', provider: 'Sentinel-1 RTC · Planetary Computer', icon: 'radar' },
  place: { label: 'Place', provider: 'OpenStreetMap Nominatim', icon: 'globe' },
  terrain: { label: 'Terrain', provider: 'Copernicus DEM via Open-Meteo', icon: 'mountain' },
  industry: { label: 'Mines & industry (3 km)', provider: 'OpenStreetMap Overpass', icon: 'pickaxe' },
  fires: { label: 'Active fires (24 h)', provider: 'NASA FIRMS VIIRS', icon: 'flame' },
};

function describeSource(key, source) {
  if (source.status !== 'ok') return source.reason || source.error || source.status;
  const d = source.data;
  switch (key) {
    case 'place':
      return d.label ?? 'Unknown place';
    case 'terrain':
      return `${d.elevationM} m elevation · ${d.slopeDeg}° slope`;
    case 'industry':
      if (!d.mines && !d.industrial) return 'No mapped mines, quarries or industry';
      return [
        d.mines && `${d.mines} mine/quarry (nearest ${d.nearestMineM} m)`,
        d.industrial && `${d.industrial} industrial area (nearest ${d.nearestIndustrialM} m)`,
      ]
        .filter(Boolean)
        .join(' · ');
    case 'sentinel2': {
      const latest = d.frames.find((f) => f.sceneId);
      const parts = [latest ? `Clearest recent pass ${formatDate(latest.date)} (${latest.cloudPct}% cloud)` : 'No clear pass'];
      if (d.change) parts.push(`${d.change.lossHa} ha lost vs ${formatDate(d.change.before)}${d.change.unreliable ? ' (not scored: scene shift)' : ''}`);
      else if (d.note) parts.push(d.note);
      return parts.join(' · ');
    }
    case 'sentinel1':
      if (!d.latest) return d.note;
      return `Newest pass ${formatDate(d.latest.date)} vs ${d.references.length} earlier · ${d.change.lossHa} ha canopy-signal drop${d.change.significant ? '' : ' (speckle level)'}`;
    case 'fires':
      return d.within25km ? `${d.within5km} within 5 km · ${d.within25km} within 25 km (nearest ${d.nearestKm} km)` : 'No fires within 25 km';
    default:
      return '';
  }
}

function ScoreHistory({ scans }) {
  const points = [...scans].reverse();
  if (points.length < 2) return <p className="muted small">History builds up as the area is rescanned.</p>;
  const w = 280;
  const h = 70;
  const x = (i) => (i / (points.length - 1)) * (w - 10) + 5;
  const y = (score) => h - 5 - (score / 100) * (h - 10);
  const path = points.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(s.riskScore).toFixed(1)}`).join(' ');
  return (
    <svg className="sparkline" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Risk score over recent scans">
      <path d={path} fill="none" stroke="#4ade80" strokeWidth="2" />
      {points.map((s, i) => (
        <circle key={s._id} cx={x(i)} cy={y(s.riskScore)} r="3.5" fill={SEVERITY_COLORS[s.severity]}>
          <title>
            {formatDateTime(s.createdAt)}: {s.riskScore}
          </title>
        </circle>
      ))}
    </svg>
  );
}

export default function WatchDetail() {
  const { id } = useParams();
  const { user, isRanger } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [showNotice, setShowNotice] = useState(Boolean(location.state?.justScanned));
  const { data, error, loading, reload } = useApi(() => watchApi.get(id), [id]);

  if (loading && !data) return <Spinner label="Loading area…" />;
  if (error) {
    return (
      <div className="page">
        <ErrorMessage error={error} title="Could not open this area" />
        <Link to="/watchlist">← Watchlist</Link>
      </div>
    );
  }

  const { watch, scans } = data;
  const scan = scans[0];
  const lat = watch.location.coordinates[1];
  const lng = watch.location.coordinates[0];
  const canEdit = isRanger || watch.createdBy?._id === user._id;

  const run = async (fn) => {
    setBusy(true);
    setActionError(null);
    try {
      await fn();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      {showNotice && (
        <Notice onDismiss={() => setShowNotice(false)}>
          <strong>Scan complete.</strong> This area is now on the watchlist{watch.autopilot ? ' and will be rescanned daily' : ''}.
        </Notice>
      )}
      <ErrorMessage error={actionError} />
      <Link to="/watchlist" className="back-link">
        ← Watchlist
      </Link>

      <header className="page-header">
        <div>
          <p className="section-kicker mono">{formatLatLng(lat, lng)}</p>
          <h1>{watch.name || watch.latest?.place || 'Watched area'}</h1>
          <p className="muted">
            {watch.latest?.place}
            {watch.latest?.protectedArea?.name && <> · inside {watch.latest.protectedArea.name}</>} · added by{' '}
            {watch.createdBy?.name ?? 'someone'} · {watch.scanCount} scan{watch.scanCount === 1 ? '' : 's'}
          </p>
        </div>
        <div className="row wrap">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(async () => { await watchApi.rescan(id); await reload(); })}>
            <Icon name="refresh" /> {busy ? 'Working…' : 'Rescan now'}
          </button>
          {canEdit && (
            <button
              type="button"
              className={`btn btn-outline toggle ${watch.autopilot ? 'on' : ''}`}
              aria-pressed={watch.autopilot}
              disabled={busy}
              onClick={() => run(async () => { await watchApi.update(id, { autopilot: !watch.autopilot }); await reload(); })}
            >
              <Icon name="robot" /> Autopilot {watch.autopilot ? 'on' : 'off'}
            </button>
          )}
          <Link to={`/report?lat=${lat}&lng=${lng}`} className="btn btn-outline">
            <Icon name="camera" /> Report here
          </Link>
          {canEdit && (
            <button
              type="button"
              className="btn btn-danger"
              disabled={busy}
              onClick={() => {
                if (window.confirm('Remove this area and its scan history from the watchlist?')) {
                  run(async () => {
                    await watchApi.remove(id);
                    navigate('/watchlist', { replace: true });
                  });
                }
              }}
            >
              <Icon name="trash" /> Remove
            </button>
          )}
        </div>
      </header>

      <div className="detail-layout">
        <div className="stack">
          {scan && (
            <div className="scan-meta">
              <SeverityBadge severity={scan.severity} score={scan.riskScore} />
              <span className="muted small">
                Scanned {timeAgo(scan.createdAt)} ({formatDateTime(scan.createdAt)}) · {scan.trigger} · took{' '}
                {(scan.durationMs / 1000).toFixed(1)} s
              </span>
            </div>
          )}
          <SatellitePanel key={scan?._id} scan={scan} lat={lat} lng={lng} />

          <section className="glass-panel">
            <h2>Data sources</h2>
            <ul className="source-list">
              {scan &&
                Object.entries(SOURCE_INFO).map(([key, info]) => {
                  const source = scan.sources?.[key] ?? { status: 'unavailable' };
                  return (
                    <li key={key} className={`source-${source.status}`}>
                      <Icon name={info.icon} />
                      <div>
                        <strong>{info.label}</strong>
                        <span className="muted small">{info.provider}</span>
                        <p>{describeSource(key, source)}</p>
                        {key === 'industry' && source.status === 'ok' && source.data.features.length > 0 && (
                          <ul className="feature-chips">
                            {source.data.features.map((f, i) => (
                              <li key={i}>
                                {f.name} · {f.distanceM} m
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <span className={`source-status ${source.status}`}>{source.status}</span>
                    </li>
                  );
                })}
            </ul>
          </section>
        </div>

        <aside className="stack">
          <section className="glass-panel">
            <h2>Why this score?</h2>
            {scan && scan.factors.length === 0 && <p className="muted">{scan.headline}</p>}
            <ul className="factor-list">
              {scan?.factors.map((f) => (
                <li key={f.label}>
                  <span>
                    <Icon name={FACTOR_ICONS[f.kind] ?? 'alert'} size={16} /> {f.label}
                  </span>
                  <b>+{f.points}</b>
                </li>
              ))}
              {scan && (
                <li className="factor-total">
                  <span>Risk score (max 100)</span>
                  <b>{scan.riskScore}</b>
                </li>
              )}
            </ul>
            <p className="muted small mt-sm">Sources that were unavailable add nothing: they never inflate the score.</p>
          </section>

          <section className="glass-panel">
            <h2>Citizen reports within 2 km</h2>
            {scan?.context.incidents.total ? (
              <ul className="mini-list">
                {scan.context.incidents.recent.map((r) => (
                  <li key={r.id}>
                    <Link to={`/incidents/${r.id}`}>{r.title}</Link>
                    <span className="small muted">
                      {CATEGORY_MAP[r.category]?.icon} {labelFor(CATEGORY_MAP, r.category)}
                    </span>
                    <StatusBadge status={r.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small">No reports in the last 90 days.</p>
            )}
          </section>

          <section className="glass-panel">
            <h2>Risk history</h2>
            <ScoreHistory scans={scans} />
            <ul className="mini-list">
              {scans.map((s) => (
                <li key={s._id}>
                  <span className="small">{formatDateTime(s.createdAt)}</span>
                  <span className="small muted">{s.trigger}</span>
                  <SeverityBadge severity={s.severity} score={s.riskScore} />
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
