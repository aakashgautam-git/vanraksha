import { labelFor, STATUS_MAP } from '../utils/constants.js';
import { formatDateTime, timeAgo } from '../utils/format.js';

const describe = (entry) => {
  if (entry.type === 'created') return 'filed the report';
  if (entry.type === 'note') return 'added a note';
  return (
    <>
      moved it to <strong>{labelFor(STATUS_MAP, entry.status)}</strong>
    </>
  );
};

export function Timeline({ entries }) {
  return (
    <ol className="timeline">
      {[...entries].reverse().map((entry) => (
        <li key={entry._id} className={`timeline-item timeline-${entry.type}`}>
          <div className="timeline-dot" aria-hidden="true" />
          <div>
            <div className="timeline-head">
              <span>
                <strong>{entry.byName ?? 'Someone'}</strong>
                {entry.byRole === 'ranger' && <span className="role-pill role-ranger">ranger</span>} {describe(entry)}
              </span>
              <time dateTime={entry.at} title={formatDateTime(entry.at)}>
                {timeAgo(entry.at)}
              </time>
            </div>
            {entry.note && entry.type !== 'created' && <p className="timeline-note">{entry.note}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Compact progress indicator shown on citizens' report cards. */
const STEPS = ['reported', 'under_review', 'dispatched', 'resolved'];

export function StatusSteps({ status }) {
  if (status === 'rejected') {
    return <p className="muted small">Closed by rangers without further action.</p>;
  }
  const current = STEPS.indexOf(status);
  return (
    <ol className="steps" aria-label={`Progress: ${labelFor(STATUS_MAP, status)}`}>
      {STEPS.map((step, index) => (
        <li key={step} className={index <= current ? 'done' : ''} aria-current={index === current ? 'step' : undefined}>
          <span className="step-dot" />
          <span className="step-label">{labelFor(STATUS_MAP, step)}</span>
        </li>
      ))}
    </ol>
  );
}
