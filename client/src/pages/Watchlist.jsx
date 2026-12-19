import { useState } from 'react';
import { Link } from 'react-router-dom';
import { watchApi } from '../api/index.js';
import { SeverityBadge } from '../components/Badges.jsx';
import { StatCard } from '../components/Charts.jsx';
import { EmptyState, ErrorMessage, Spinner } from '../components/Feedback.jsx';
import { Icon } from '../components/Icon.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { timeAgo } from '../utils/format.js';
import { formatLatLng } from '../utils/imagery.js';

export default function Watchlist() {
  const { user, isRanger } = useAuth();
  const { data, error, loading, reload, setData } = useApi(() => watchApi.list(), []);
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState(null);

  const canEdit = (w) => isRanger || w.createdBy?._id === user._id;

  const act = async (id, fn) => {
    setBusy(id);
    setActionError(null);
    try {
      await fn();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(null);
    }
  };

  const toggleAutopilot = (w) =>
    act(w._id, async () => {
      const updated = await watchApi.update(w._id, { autopilot: !w.autopilot });
      setData((list) => list.map((x) => (x._id === w._id ? { ...x, autopilot: updated.autopilot } : x)));
    });

  const rescan = (w) =>
    act(w._id, async () => {
      await watchApi.rescan(w._id);
      await reload();
    });

  if (loading && !data) return <Spinner label="Loading watchlist…" />;
  if (error) return <ErrorMessage error={error} onRetry={reload} title="Could not load the watchlist" />;

  const counts = data.reduce(
    (acc, w) => {
      acc[w.latest?.severity ?? 'low'] += 1;
      if (w.autopilot) acc.autopilot += 1;
      return acc;
    },
    { critical: 0, high: 0, medium: 0, low: 0, autopilot: 0 },
  );

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="section-kicker">Watchlist</p>
          <h1>Every tile under watch</h1>
          <p className="muted">Sorted by risk. Autopilot rescans an area once its last scan is a day old.</p>
        </div>
        <Link to="/scan" className="btn btn-primary">
          <Icon name="plus" /> Add an area
        </Link>
      </header>

      <section className="stat-grid five">
        <StatCard label="Watched areas" value={data.length} />
        <StatCard label="Critical" value={counts.critical} tone={counts.critical ? 'danger' : undefined} />
        <StatCard label="High" value={counts.high} />
        <StatCard label="Medium / low" value={counts.medium + counts.low} />
        <StatCard label="On autopilot" value={counts.autopilot} />
      </section>

      <ErrorMessage error={actionError} />

      {data.length === 0 ? (
        <EmptyState icon="🛰️" title="Nothing on the watchlist yet">
          <Link to="/scan">Scan your first area</Link>.
        </EmptyState>
      ) : (
        <section className="glass-panel table-card">
          <table className="table">
            <thead>
              <tr>
                <th>Risk</th>
                <th>Area</th>
                <th>Top signal</th>
                <th>Last scan</th>
                <th>Autopilot</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {data.map((w) => (
                <tr key={w._id}>
                  <td>{w.latest?.severity ? <SeverityBadge severity={w.latest.severity} score={w.latest.riskScore} /> : '—'}</td>
                  <td>
                    <Link to={`/watchlist/${w._id}`} className="row-title">
                      {w.name || 'Unnamed area'}
                    </Link>
                    <div className="small muted">
                      <span className="mono">{formatLatLng(w.location.coordinates[1], w.location.coordinates[0])}</span>
                      {w.latest?.place && <> · {w.latest.place}</>}
                    </div>
                  </td>
                  <td className="small">{w.latest?.headline ?? '—'}</td>
                  <td className="small muted">
                    {w.lastScannedAt ? timeAgo(w.lastScannedAt) : 'never'} · {w.scanCount} scan{w.scanCount === 1 ? '' : 's'}
                  </td>
                  <td>
                    <button
                      type="button"
                      className={`switch ${w.autopilot ? 'on' : ''}`}
                      role="switch"
                      aria-checked={w.autopilot}
                      aria-label={`Autopilot for ${w.name || 'this area'}`}
                      disabled={!canEdit(w) || busy === w._id}
                      onClick={() => toggleAutopilot(w)}
                    >
                      <i />
                    </button>
                  </td>
                  <td className="row-actions">
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy === w._id} onClick={() => rescan(w)}>
                      <Icon name="refresh" size={15} /> {busy === w._id ? 'Scanning…' : 'Rescan'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
