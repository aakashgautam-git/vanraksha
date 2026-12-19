export function Pagination({ page, totalPages, total, onChange }) {
  if (totalPages <= 1) return <p className="muted small">{total} result{total === 1 ? '' : 's'}</p>;
  return (
    <nav className="pagination" aria-label="Pagination">
      <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        ← Previous
      </button>
      <span className="muted small">
        Page {page} of {totalPages} · {total} results
      </span>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
      >
        Next →
      </button>
    </nav>
  );
}
