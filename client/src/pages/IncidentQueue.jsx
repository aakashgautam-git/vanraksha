import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { incidentApi } from '../api/index.js';
import { CategoryTag, SeverityBadge, StatusBadge } from '../components/Badges.jsx';
import { EmptyState, ErrorMessage, Spinner } from '../components/Feedback.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { useApi } from '../hooks/useApi.js';
import { useDebouncedValue } from '../hooks/useDebouncedValue.js';
import { CATEGORIES, SEVERITIES, STATUSES } from '../utils/constants.js';
import { timeAgo } from '../utils/format.js';

const FILTER_KEYS = ['status', 'severity', 'category', 'assigned', 'sort', 'q', 'page'];

export default function IncidentQueue() {
  // Filters live in the URL so a filtered view can be bookmarked or shared.
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const params = Object.fromEntries(FILTER_KEYS.map((key) => [key, searchParams.get(key) ?? '']));
  const [search, setSearch] = useState(params.q);
  const debouncedSearch = useDebouncedValue(search, 400);

  const setFilter = (key, value) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value);
      else next.delete(key);
      if (key !== 'page') next.delete('page');
      return next;
    });
  };

  useEffect(() => {
    setSearchParams((prev) => {
      if ((prev.get('q') ?? '') === debouncedSearch.trim()) return prev;
      const next = new URLSearchParams(prev);
      if (debouncedSearch.trim()) next.set('q', debouncedSearch.trim());
      else next.delete('q');
      next.delete('page');
      return next;
    });
  }, [debouncedSearch, setSearchParams]);

  const query = searchParams.toString();
  const { data, error, loading, reload } = useApi(() => {
    const apiParams = Object.fromEntries(new URLSearchParams(query));
    return incidentApi.list({ limit: 15, ...apiParams });
  }, [query]);

  const hasFilters = FILTER_KEYS.some((key) => key !== 'page' && key !== 'sort' && params[key]);

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Incident queue</h1>
          <p className="muted">Highest priority first. Click a row to review and act.</p>
        </div>
      </header>

      <section className="card filters" aria-label="Filters">
        <input
          type="search"
          placeholder="Search title, description, landmark…"
          aria-label="Search incidents"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select aria-label="Status" value={params.status} onChange={(e) => setFilter('status', e.target.value)}>
          <option value="">All statuses</option>
          <option value="reported,under_review,dispatched">Open (any)</option>
          {STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <select aria-label="Severity" value={params.severity} onChange={(e) => setFilter('severity', e.target.value)}>
          <option value="">All severities</option>
          {SEVERITIES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <select aria-label="Category" value={params.category} onChange={(e) => setFilter('category', e.target.value)}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        <select aria-label="Assignment" value={params.assigned} onChange={(e) => setFilter('assigned', e.target.value)}>
          <option value="">Anyone</option>
          <option value="me">Assigned to me</option>
          <option value="none">Unassigned</option>
        </select>
        <select aria-label="Sort by" value={params.sort || 'priority'} onChange={(e) => setFilter('sort', e.target.value)}>
          <option value="priority">Sort: priority</option>
          <option value="newest">Sort: newest</option>
          <option value="oldest">Sort: oldest</option>
        </select>
        {hasFilters && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setSearch('');
              setSearchParams({});
            }}
          >
            Clear filters
          </button>
        )}
      </section>

      <ErrorMessage error={error} onRetry={reload} title="Could not load incidents" />
      {loading && !data && <Spinner />}

      {data && data.items.length === 0 && (
        <EmptyState icon="✅" title={hasFilters ? 'No incidents match these filters' : 'The queue is empty'} />
      )}

      {data && data.items.length > 0 && (
        <section className={`card table-card ${loading ? 'is-loading' : ''}`}>
          <table className="table">
            <thead>
              <tr>
                <th>Priority</th>
                <th>Incident</th>
                <th>Status</th>
                <th>Protected area</th>
                <th>Assigned</th>
                <th>Filed</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((incident) => (
                <tr key={incident._id} className="clickable" onClick={() => navigate(`/incidents/${incident._id}`)}>
                  <td>
                    <SeverityBadge severity={incident.severity} score={incident.priorityScore} />
                  </td>
                  <td>
                    <Link to={`/incidents/${incident._id}`} className="row-title" onClick={(e) => e.stopPropagation()}>
                      {incident.title}
                    </Link>
                    <div className="small">
                      <CategoryTag category={incident.category} />
                    </div>
                  </td>
                  <td>
                    <StatusBadge status={incident.status} />
                  </td>
                  <td className="small">{incident.watchArea?.name ?? <span className="muted">—</span>}</td>
                  <td className="small">{incident.assignedTo?.name ?? <span className="muted">Unassigned</span>}</td>
                  <td className="small muted">{timeAgo(incident.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            total={data.total}
            onChange={(page) => setFilter('page', String(page))}
          />
        </section>
      )}
    </div>
  );
}
