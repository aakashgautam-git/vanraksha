import { useState } from 'react';
import { Link } from 'react-router-dom';
import { incidentApi } from '../api/index.js';
import { CategoryTag, StatusBadge } from '../components/Badges.jsx';
import { EmptyState, ErrorMessage, Spinner } from '../components/Feedback.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { StatusSteps } from '../components/Timeline.jsx';
import { useApi } from '../hooks/useApi.js';
import { timeAgo } from '../utils/format.js';

export default function MyReports() {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi(() => incidentApi.list({ page, limit: 10, sort: 'newest' }), [page]);

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>My reports</h1>
          <p className="muted">Follow what rangers are doing about each report you have filed.</p>
        </div>
        <Link to="/report" className="btn btn-primary">
          + New report
        </Link>
      </header>

      <ErrorMessage error={error} onRetry={reload} title="Could not load your reports" />
      {loading && !data && <Spinner />}

      {data && data.items.length === 0 && (
        <EmptyState title="No reports yet">
          Seen something that harms a forest? <Link to="/report">File your first report</Link>.
        </EmptyState>
      )}

      {data && data.items.length > 0 && (
        <>
          <ul className="report-list">
            {data.items.map((incident) => (
              <li key={incident._id}>
                <Link to={`/incidents/${incident._id}`} className="card report-card">
                  <div className="report-card-head">
                    <CategoryTag category={incident.category} />
                    <StatusBadge status={incident.status} />
                  </div>
                  <h3>{incident.title}</h3>
                  <p className="muted small">
                    Filed {timeAgo(incident.createdAt)}
                    {incident.locationName && <> · {incident.locationName}</>}
                    {incident.watchArea?.name && <> · inside {incident.watchArea.name}</>}
                  </p>
                  <StatusSteps status={incident.status} />
                </Link>
              </li>
            ))}
          </ul>
          <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onChange={setPage} />
        </>
      )}
    </div>
  );
}
