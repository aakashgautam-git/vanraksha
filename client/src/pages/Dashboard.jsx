import { Link } from 'react-router-dom';
import { statsApi, watchAreaApi } from '../api/index.js';
import { BarList, DailyChart, StatCard } from '../components/Charts.jsx';
import { ErrorMessage, Spinner } from '../components/Feedback.jsx';
import { IncidentMap } from '../components/Maps.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { CATEGORY_MAP, labelFor, SEVERITIES, SEVERITY_COLORS, STATUS_MAP, STATUSES } from '../utils/constants.js';
import { formatHours } from '../utils/format.js';

export default function Dashboard() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApi(
    () => Promise.all([statsApi.overview(), watchAreaApi.list()]).then(([stats, areas]) => ({ stats, areas })),
    [],
  );

  if (loading && !data) return <Spinner label="Loading dashboard…" />;
  if (error) return <ErrorMessage error={error} onRetry={reload} title="Could not load the dashboard" />;

  const { stats, areas } = data;
  const { kpis } = stats;

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Good to see you, {user.name.split(' ')[0]}</h1>
          <p className="muted">Here is what needs attention across your watch areas.</p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-ghost btn-sm" onClick={reload} disabled={loading}>
            {loading ? 'Refreshing…' : '↻ Refresh'}
          </button>
          <Link to="/queue?status=reported,under_review,dispatched" className="btn btn-primary">
            Open queue →
          </Link>
        </div>
      </header>

      <section className="stat-grid">
        <StatCard label="Open incidents" value={kpis.open} hint="Reported, under review or dispatched" />
        <StatCard label="Critical & open" value={kpis.criticalOpen} tone={kpis.criticalOpen ? 'danger' : undefined} hint="Score of 75 or more" />
        <StatCard label="New in last 7 days" value={kpis.reportedLast7d} />
        <StatCard label="Median first response" value={formatHours(kpis.medianResponseHours)} hint="Filed → first ranger action (90 days)" />
        <StatCard label="Resolved (30 days)" value={kpis.resolvedLast30d} />
        <StatCard
          label="Confirmation rate"
          value={kpis.confirmationRate === null ? '—' : `${kpis.confirmationRate}%`}
          hint="Closed reports verified as real (30 days)"
        />
      </section>

      <div className="dashboard-grid">
        <section className="card span-2">
          <div className="section-head">
            <h2>Open incidents map</h2>
            <div className="legend">
              {SEVERITIES.map((s) => (
                <span key={s.value}>
                  <i style={{ background: SEVERITY_COLORS[s.value] }} /> {s.label}
                </span>
              ))}
            </div>
          </div>
          <IncidentMap points={stats.mapPoints} areas={areas} className="map map-lg" />
        </section>

        <section className="card">
          <h2>Open incidents by severity</h2>
          <BarList
            items={SEVERITIES.map((s) => ({
              key: s.value,
              label: s.label,
              value: stats.openBySeverity[s.value] ?? 0,
              color: SEVERITY_COLORS[s.value],
            }))}
            emptyText="No open incidents"
          />
          <h2 className="mt">Pipeline</h2>
          <BarList
            items={STATUSES.map((s) => ({ key: s.value, label: labelFor(STATUS_MAP, s.value), value: stats.byStatus[s.value] ?? 0 }))}
          />
        </section>

        <section className="card">
          <h2>Reports per day (last 14 days)</h2>
          <DailyChart days={stats.daily} />
        </section>

        <section className="card">
          <h2>By category</h2>
          <BarList
            items={stats.byCategory.map(({ category, count }) => ({
              key: category,
              label: `${CATEGORY_MAP[category]?.icon ?? ''} ${labelFor(CATEGORY_MAP, category)}`,
              value: count,
            }))}
          />
        </section>

        <section className="card">
          <h2>Most affected protected areas</h2>
          {stats.topAreas.length === 0 ? (
            <p className="muted">No incidents inside watch areas yet.</p>
          ) : (
            <table className="table compact">
              <thead>
                <tr>
                  <th>Area</th>
                  <th className="num">Open</th>
                  <th className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {stats.topAreas.map((area) => (
                  <tr key={area.name}>
                    <td>{area.name}</td>
                    <td className="num">{area.open}</td>
                    <td className="num">{area.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
