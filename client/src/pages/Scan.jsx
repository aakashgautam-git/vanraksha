import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { firesApi, publicApi, watchApi, watchAreaApi } from '../api/index.js';
import { SeverityBadge } from '../components/Badges.jsx';
import { Icon } from '../components/Icon.jsx';
import { MonitorMap } from '../components/Maps.jsx';
import { useApi } from '../hooks/useApi.js';
import { timeAgo } from '../utils/format.js';
import { formatLatLng, parseCoordinates } from '../utils/imagery.js';

function FireHotspots({ fires }) {
  if (fires.loading && !fires.data) {
    return (
      <div className="stack-sm">
        <div className="skeleton-row" />
        <div className="skeleton-row" />
      </div>
    );
  }
  const data = fires.data;
  if (fires.error || data?.status === 'unavailable') {
    return <p className="panel-note">NASA FIRMS is not responding right now. Try again later.</p>;
  }
  if (!data?.enabled) {
    return (
      <p className="panel-note">
        Live hotspots need a free NASA FIRMS key. Add <code>FIRMS_MAP_KEY</code> to <code>server/.env</code> (get one at
        firms.modaps.eosdis.nasa.gov/api/map_key).
      </p>
    );
  }
  if (data.hotspots.length === 0) return <p className="panel-note">No active fires detected in India in the last 24 h.</p>;
  return (
    <ul className="hotspot-list">
      {data.hotspots.slice(0, 5).map((h, i) => (
        <li key={i}>
          <Icon name="flame" size={16} className="fire-icon" />
          <span className="mono">{formatLatLng(h.lat, h.lng, 3)}</span>
          <span className="muted small">
            {h.frpMW} MW · {timeAgo(h.acquiredAt)}
          </span>
        </li>
      ))}
      <li className="muted small">{data.total} hotspots in the last 24 h (VIIRS)</li>
    </ul>
  );
}

export default function Scan() {
  const navigate = useNavigate();
  const [coords, setCoords] = useState('');
  const [name, setName] = useState('');
  const [autopilot, setAutopilot] = useState(true);
  const [error, setError] = useState(null);
  const [duplicateId, setDuplicateId] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [locating, setLocating] = useState(false);

  const watches = useApi(() => watchApi.list(), []);
  const areas = useApi(() => watchAreaApi.list(), []);
  const fires = useApi(() => firesApi.india(), []);
  const highlight = useApi(() => publicApi.highlight(), []);

  const selected = useMemo(() => parseCoordinates(coords), [coords]);
  const medianS = highlight.data?.totals.medianScanMs ? Math.round(highlight.data.totals.medianScanMs / 1000) : null;

  const pick = ({ lat, lng }) => {
    setCoords(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
    setError(null);
    setDuplicateId(null);
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) return setError('Your browser does not support location access.');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => {
        pick({ lat: c.latitude, lng: c.longitude });
        setLocating(false);
      },
      () => {
        setError('Could not get your location. Click the map instead.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  const handleScan = async (event) => {
    event.preventDefault();
    if (!selected) {
      setError('Enter coordinates as "lat, lng" (e.g. 12.50, 75.80) or click the map.');
      return;
    }
    setScanning(true);
    setError(null);
    setDuplicateId(null);
    try {
      const { watch } = await watchApi.create({ ...selected, name: name.trim() || undefined, autopilot });
      navigate(`/watchlist/${watch._id}`, { state: { justScanned: true } });
    } catch (err) {
      setError(err.message);
      setDuplicateId(err.meta?.watchId ?? null);
      setScanning(false);
    }
  };

  const top = (watches.data ?? []).slice(0, 5);

  return (
    <div className="console">
      <aside className="console-panel glass-panel">
        <form onSubmit={handleScan} noValidate>
          <h2 className="panel-title">
            <Icon name="pin" /> Area of interest
          </h2>

          <label className="field-label" htmlFor="coords">
            Coordinates (lat, lng)
          </label>
          <input
            id="coords"
            className="input-dark mono"
            placeholder="Click the map, or type 12.50, 75.80"
            value={coords}
            onChange={(e) => {
              setCoords(e.target.value);
              setError(null);
            }}
            aria-invalid={Boolean(error && !selected)}
          />

          <label className="field-label" htmlFor="aoi-name">
            Name (optional)
          </label>
          <input
            id="aoi-name"
            className="input-dark"
            placeholder="e.g. Kodagu block 4"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />

          <button type="button" className="btn btn-outline btn-block" onClick={useMyLocation} disabled={locating}>
            <Icon name="crosshair" /> {locating ? 'Locating…' : 'Use my location'}
          </button>

          <div className="scan-actions">
            <button type="submit" className="btn btn-primary btn-lg" disabled={scanning}>
              <Icon name="search" /> {scanning ? 'Scanning…' : 'Scan & add to watchlist'}
            </button>
            <button
              type="button"
              className={`btn btn-outline btn-lg toggle ${autopilot ? 'on' : ''}`}
              aria-pressed={autopilot}
              title="Rescan this area automatically every 24 hours"
              onClick={() => setAutopilot((on) => !on)}
            >
              <Icon name="robot" /> Autopilot
            </button>
          </div>

          {scanning && (
            <div className="scan-progress" role="status">
              <span className="spinner" /> Checking protected areas, reports, OpenStreetMap, terrain and fires…
            </div>
          )}
          {error && (
            <div className="alert alert-error" role="alert">
              <span>
                {error}
                {duplicateId && (
                  <>
                    {' '}
                    <Link to={`/watchlist/${duplicateId}`}>Open the existing area →</Link>
                  </>
                )}
              </span>
            </div>
          )}

          <p className="panel-note">
            A 1.28 km tile · autopilot {autopilot ? 'rescans daily' : 'is off'}
            {medianS !== null && (
              <>
                {' '}
                · scans currently take <strong>~{medianS} s</strong> (median)
              </>
            )}
            .
          </p>
        </form>

        <h3 className="panel-subtitle">
          <Icon name="flame" size={16} className="fire-icon" /> Live forest-fire hotspots
        </h3>
        <FireHotspots fires={fires} />

        <h3 className="panel-subtitle">
          <Icon name="eye" size={16} /> Highest-priority watched areas
        </h3>
        {watches.loading && !watches.data && <div className="skeleton-row tall" />}
        {watches.error && <p className="panel-note">Could not load the watchlist.</p>}
        {watches.data?.length === 0 && <p className="panel-note">Nothing on the watchlist yet. Scan your first area above.</p>}
        <ul className="watch-cards">
          {top.map((w) => (
            <li key={w._id}>
              <Link to={`/watchlist/${w._id}`} className="watch-card">
                <div className="watch-card-head">
                  <span className="mono">{formatLatLng(w.location.coordinates[1], w.location.coordinates[0])}</span>
                  {w.latest?.severity && <SeverityBadge severity={w.latest.severity} score={w.latest.riskScore} />}
                </div>
                <div className="muted small">
                  {w.name || w.latest?.place || 'Watched area'} · {w.latest?.headline ?? 'Not scanned yet'} ·{' '}
                  {w.lastScannedAt ? `scanned ${timeAgo(w.lastScannedAt)}` : 'queued'}
                </div>
              </Link>
            </li>
          ))}
        </ul>
        {watches.data?.length > 5 && (
          <Link to="/watchlist" className="see-all">
            See all {watches.data.length} areas →
          </Link>
        )}
      </aside>

      <section className="console-map glass-panel">
        <MonitorMap
          selected={selected}
          onPick={pick}
          watches={watches.data ?? []}
          fires={fires.data?.hotspots ?? []}
          areas={areas.data ?? []}
        />
      </section>
    </div>
  );
}
