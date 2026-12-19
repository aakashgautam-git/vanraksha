import { CATEGORY_MAP, labelFor, SEVERITY_MAP, STATUS_MAP } from '../utils/constants.js';

export function StatusBadge({ status }) {
  return (
    <span className={`badge status-${status}`} title={STATUS_MAP[status]?.hint}>
      {labelFor(STATUS_MAP, status)}
    </span>
  );
}

export function SeverityBadge({ severity, score }) {
  return (
    <span className={`badge severity-${severity}`}>
      {labelFor(SEVERITY_MAP, severity)}
      {score !== undefined && <span className="badge-score">{score}</span>}
    </span>
  );
}

export function CategoryTag({ category }) {
  const item = CATEGORY_MAP[category];
  return (
    <span className="category-tag">
      <span aria-hidden="true">{item?.icon ?? '❓'}</span> {item?.label ?? category}
    </span>
  );
}
