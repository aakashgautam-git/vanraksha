import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { incidentApi, userApi } from '../api/index.js';
import { CategoryTag, SeverityBadge, StatusBadge } from '../components/Badges.jsx';
import { ErrorMessage, Notice, Spinner } from '../components/Feedback.jsx';
import { FormField } from '../components/FormField.jsx';
import { IncidentMap } from '../components/Maps.jsx';
import { Timeline } from '../components/Timeline.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { ACTION_LABELS, labelFor, NOTE_REQUIRED, STATUS_MAP, TRANSITIONS } from '../utils/constants.js';
import { formatCoords, formatDateTime, pointToLatLng } from '../utils/format.js';

function PriorityBreakdown({ incident }) {
  return (
    <section className="card">
      <div className="section-head">
        <h2>Why this priority?</h2>
        <SeverityBadge severity={incident.severity} score={incident.priorityScore} />
      </div>
      <ul className="factor-list">
        {incident.priorityFactors.map((factor) => (
          <li key={factor.label}>
            <span>{factor.label}</span>
            <b>+{factor.points}</b>
          </li>
        ))}
        <li className="factor-total">
          <span>Priority score (max 100)</span>
          <b>{incident.priorityScore}</b>
        </li>
      </ul>
    </section>
  );
}

function RangerActions({ incident, onUpdated }) {
  const { user } = useAuth();
  const [target, setTarget] = useState(null);
  const [note, setNote] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const rangers = useApi(() => userApi.rangers(), []);

  const choose = (status) => {
    setTarget(status);
    setNote('');
    setAssigneeId(user._id);
    setError(null);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (NOTE_REQUIRED.includes(target) && !note.trim()) {
      setError('Please add a note explaining the outcome.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await incidentApi.changeStatus(incident._id, {
        status: target,
        note: note.trim() || undefined,
        assigneeId: target === 'dispatched' ? assigneeId : undefined,
      });
      onUpdated(updated);
      setTarget(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const allowed = TRANSITIONS[incident.status] ?? [];

  return (
    <section className="card ranger-panel">
      <h2>Ranger actions</h2>
      <p className="muted small">
        Current status: <StatusBadge status={incident.status} />
        {incident.assignedTo && <> · assigned to {incident.assignedTo.name}</>}
      </p>

      <div className="action-buttons">
        {allowed.map((status) => (
          <button
            key={status}
            type="button"
            className={`btn btn-sm ${status === 'rejected' ? 'btn-secondary' : 'btn-primary'} ${target === status ? 'active' : ''}`}
            onClick={() => choose(status)}
          >
            {ACTION_LABELS[status] && !['resolved', 'rejected'].includes(incident.status) ? ACTION_LABELS[status] : 'Reopen'}
          </button>
        ))}
      </div>

      {target && (
        <form onSubmit={submit} className="action-form">
          <h3>{labelFor(STATUS_MAP, target)}</h3>
          {target === 'dispatched' && (
            <FormField label="Assign to">
              {(props) => (
                <select {...props} value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
                  {(rangers.data ?? [{ _id: user._id, name: user.name }]).map((ranger) => (
                    <option key={ranger._id} value={ranger._id}>
                      {ranger.name}
                      {ranger._id === user._id ? ' (me)' : ''}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
          )}
          <FormField
            label={NOTE_REQUIRED.includes(target) ? 'Outcome note' : 'Note (optional)'}
            required={NOTE_REQUIRED.includes(target)}
            error={error}
          >
            {(props) => (
              <textarea
                {...props}
                rows={3}
                maxLength={1000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={target === 'rejected' ? 'e.g. Duplicate of an earlier report / authorised activity' : ''}
              />
            )}
          </FormField>
          <div className="row">
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
              {saving ? 'Saving…' : 'Confirm'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTarget(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function NoteForm({ incidentId, onUpdated }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (!note.trim()) return;
    setSaving(true);
    setError(null);
    try {
      onUpdated(await incidentApi.addNote(incidentId, note.trim()));
      setNote('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="note-form">
      <FormField label="Add an update" error={error}>
        {(props) => (
          <textarea
            {...props}
            rows={2}
            maxLength={1000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="New information, directions to the spot, follow-up…"
          />
        )}
      </FormField>
      <button type="submit" className="btn btn-secondary btn-sm" disabled={saving || !note.trim()}>
        {saving ? 'Posting…' : 'Post update'}
      </button>
    </form>
  );
}

export default function IncidentDetail() {
  const { id } = useParams();
  const { user, isRanger } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [showFiled, setShowFiled] = useState(Boolean(location.state?.justFiled));
  const [deleteError, setDeleteError] = useState(null);
  const { data: incident, error, loading, reload, setData } = useApi(() => incidentApi.get(id), [id]);

  if (loading && !incident) return <Spinner />;
  if (error) {
    return (
      <div>
        <ErrorMessage error={error} onRetry={error.status === 404 ? undefined : reload} title="Could not open this incident" />
        <Link to={isRanger ? '/queue' : '/my-reports'}>← Back</Link>
      </div>
    );
  }

  const { lat, lng } = pointToLatLng(incident.location);
  const isReporter = incident.reporter?._id === user._id;
  const canWithdraw = isRanger || (isReporter && incident.status === 'reported');

  const handleDelete = async () => {
    const message = isRanger ? 'Delete this incident permanently?' : 'Withdraw this report? This cannot be undone.';
    if (!window.confirm(message)) return;
    try {
      await incidentApi.remove(incident._id);
      navigate(isRanger ? '/queue' : '/my-reports', { replace: true });
    } catch (err) {
      setDeleteError(err);
    }
  };

  return (
    <div>
      {showFiled && (
        <Notice onDismiss={() => setShowFiled(false)}>
          <strong>Thank you! Your report has been filed.</strong> Rangers have been notified. You can follow its progress on
          this page.
        </Notice>
      )}
      <ErrorMessage error={deleteError} />

      <Link to={isRanger ? '/queue' : '/my-reports'} className="back-link">
        ← {isRanger ? 'Incident queue' : 'My reports'}
      </Link>

      <header className="page-header detail-header">
        <div>
          <div className="row wrap">
            <CategoryTag category={incident.category} />
            <StatusBadge status={incident.status} />
            <SeverityBadge severity={incident.severity} score={incident.priorityScore} />
          </div>
          <h1>{incident.title}</h1>
          <p className="muted">
            Reported by {incident.reporter?.name ?? 'a citizen'} on {formatDateTime(incident.createdAt)}
          </p>
        </div>
        {canWithdraw && (
          <button type="button" className="btn btn-danger btn-sm" onClick={handleDelete}>
            {isRanger ? 'Delete' : 'Withdraw report'}
          </button>
        )}
      </header>

      <div className="detail-layout">
        <div className="stack">
          <section className="card">
            <h2>What was reported</h2>
            <p className="prewrap">{incident.description}</p>
            <dl className="meta-grid">
              <div>
                <dt>Estimated area</dt>
                <dd>{incident.estimatedAreaHa ? `${incident.estimatedAreaHa} ha` : 'Not given'}</dd>
              </div>
              <div>
                <dt>Landmark</dt>
                <dd>{incident.locationName || '—'}</dd>
              </div>
              <div>
                <dt>Protected area</dt>
                <dd>
                  {incident.watchArea?.name
                    ? `${incident.watchArea.name} (${incident.watchArea.protectionLevel})`
                    : 'Outside watched areas'}
                </dd>
              </div>
              <div>
                <dt>Coordinates</dt>
                <dd>
                  <a href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`} target="_blank" rel="noreferrer">
                    {formatCoords(lat, lng)} ↗
                  </a>
                </dd>
              </div>
            </dl>
            {incident.photoUrl && (
              <a href={incident.photoUrl} target="_blank" rel="noreferrer">
                <img src={incident.photoUrl} alt={`Photo submitted with: ${incident.title}`} className="incident-photo" />
              </a>
            )}
          </section>

          <section className="card">
            <h2>Activity</h2>
            <NoteForm incidentId={incident._id} onUpdated={setData} />
            <Timeline entries={incident.timeline} />
          </section>
        </div>

        <aside className="stack">
          {isRanger && <RangerActions incident={incident} onUpdated={setData} />}
          <section className="card">
            <IncidentMap
              points={[{ ...incident, lat, lng, linkable: false }]}
              center={[lat, lng]}
              zoom={12}
              className="map map-sm"
            />
          </section>
          <PriorityBreakdown incident={incident} />
        </aside>
      </div>
    </div>
  );
}
