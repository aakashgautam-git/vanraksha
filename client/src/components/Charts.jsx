import { formatShortDate } from '../utils/format.js';

export function StatCard({ label, value, hint, tone }) {
  return (
    <div className={`stat-card ${tone ? `stat-${tone}` : ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value ?? '—'}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  );
}

/** Horizontal bars: [{ key, label, value, color? }]. */
export function BarList({ items, emptyText = 'No data yet' }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  if (items.every((item) => item.value === 0)) return <p className="muted">{emptyText}</p>;

  return (
    <ul className="bar-list">
      {items.map((item) => (
        <li key={item.key}>
          <div className="bar-row">
            <span>{item.label}</span>
            <strong>{item.value}</strong>
          </div>
          <div className="bar-track">
            <div
              className="bar-fill"
              style={{ width: `${(item.value / max) * 100}%`, background: item.color }}
              role="presentation"
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Column chart of reports per day. */
export function DailyChart({ days }) {
  const max = Math.max(1, ...days.map((d) => d.count));
  const total = days.reduce((sum, d) => sum + d.count, 0);

  return (
    <figure className="daily-chart" aria-label={`${total} reports in the last ${days.length} days`}>
      <div className="daily-bars">
        {days.map((day) => (
          <div key={day.date} className="daily-col" title={`${formatShortDate(day.date)}: ${day.count}`}>
            <span className="daily-count">{day.count || ''}</span>
            <div className="daily-bar" style={{ height: `${(day.count / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <figcaption className="daily-axis">
        <span>{formatShortDate(days[0].date)}</span>
        <span>{formatShortDate(days.at(-1).date)}</span>
      </figcaption>
    </figure>
  );
}
