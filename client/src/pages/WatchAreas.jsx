import { useMemo, useState } from 'react';
import { watchAreaApi } from '../api/index.js';
import { EmptyState, ErrorMessage, Notice, Spinner } from '../components/Feedback.jsx';
import { FormField } from '../components/FormField.jsx';
import { LocationPicker } from '../components/Maps.jsx';
import { useApi } from '../hooks/useApi.js';
import { AREA_TYPE_MAP, AREA_TYPES, labelFor } from '../utils/constants.js';
import { fieldErrorsFrom } from '../utils/validation.js';

const EMPTY = { name: '', type: 'national_park', protectionLevel: 'strict', state: '', description: '', lat: '', lng: '', radiusKm: '10' };

const toForm = (area) => ({
  name: area.name,
  type: area.type,
  protectionLevel: area.protectionLevel,
  state: area.state ?? '',
  description: area.description ?? '',
  lat: String(area.center.coordinates[1]),
  lng: String(area.center.coordinates[0]),
  radiusKm: String(area.radiusKm),
});

function validate(form) {
  const errors = {};
  if (form.name.trim().length < 3) errors.name = 'Name must be at least 3 characters';
  const lat = Number(form.lat);
  const lng = Number(form.lng);
  if (form.lat === '' || form.lng === '' || Number.isNaN(lat) || Number.isNaN(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    errors.location = 'Click the map to set the centre';
  }
  const radius = Number(form.radiusKm);
  if (Number.isNaN(radius) || radius < 0.1 || radius > 100) errors.radiusKm = 'Radius must be between 0.1 and 100 km';
  return errors;
}

export default function WatchAreas() {
  const { data: areas, error, loading, reload } = useApi(() => watchAreaApi.list(), []);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  const update = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const reset = () => {
    setForm(EMPTY);
    setEditingId(null);
    setErrors({});
    setFormError(null);
  };

  const startEdit = (area) => {
    setForm(toForm(area));
    setEditingId(area._id);
    setErrors({});
    setFormError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length) return;

    const body = { ...form, lat: Number(form.lat), lng: Number(form.lng), radiusKm: Number(form.radiusKm) };
    setSaving(true);
    setFormError(null);
    try {
      if (editingId) await watchAreaApi.update(editingId, body);
      else await watchAreaApi.create(body);
      setMessage(`${body.name} ${editingId ? 'updated' : 'added'}.`);
      reset();
      reload();
    } catch (err) {
      setErrors(fieldErrorsFrom(err));
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (area) => {
    if (!window.confirm(`Delete ${area.name}? Existing incidents keep their record of it.`)) return;
    try {
      await watchAreaApi.remove(area._id);
      setMessage(`${area.name} deleted.`);
      if (editingId === area._id) reset();
      reload();
    } catch (err) {
      setFormError(err.message);
    }
  };

  // Memoised: the map re-centres whenever this object's identity changes.
  const validCenter = useMemo(() => {
    const lat = form.lat === '' ? NaN : Number(form.lat);
    const lng = form.lng === '' ? NaN : Number(form.lng);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  }, [form.lat, form.lng]);

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Watch areas</h1>
          <p className="muted">
            Protected areas used to prioritise reports. A report inside a <strong>strict</strong> area gets +40 points; a{' '}
            <strong>moderate</strong> one gets +20.
          </p>
        </div>
      </header>

      {message && <Notice onDismiss={() => setMessage(null)}>{message}</Notice>}

      <div className="report-layout">
        <form className="card" onSubmit={handleSubmit} noValidate>
          <h2>{editingId ? 'Edit area' : 'Add an area'}</h2>
          {formError && (
            <div className="alert alert-error" role="alert">
              {formError}
            </div>
          )}
          <FormField label="Name" required error={errors.name}>
            {(props) => <input {...props} value={form.name} onChange={update('name')} maxLength={100} />}
          </FormField>
          <div className="grid-2">
            <FormField label="Type" required>
              {(props) => (
                <select {...props} value={form.type} onChange={update('type')}>
                  {AREA_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
            <FormField label="Protection" required>
              {(props) => (
                <select {...props} value={form.protectionLevel} onChange={update('protectionLevel')}>
                  <option value="strict">Strict (+40)</option>
                  <option value="moderate">Moderate (+20)</option>
                </select>
              )}
            </FormField>
          </div>
          <div className="grid-2">
            <FormField label="State" error={errors.state}>
              {(props) => <input {...props} value={form.state} onChange={update('state')} maxLength={60} />}
            </FormField>
            <FormField label="Radius (km)" required error={errors.radiusKm}>
              {(props) => <input {...props} type="number" min="0.1" max="100" step="0.1" value={form.radiusKm} onChange={update('radiusKm')} />}
            </FormField>
          </div>
          <FormField label="Description" error={errors.description}>
            {(props) => <textarea {...props} rows={2} maxLength={500} value={form.description} onChange={update('description')} />}
          </FormField>

          <p className="muted small">Click the map to set the centre. The dashed circle shows the area.</p>
          <LocationPicker
            value={validCenter}
            onChange={({ lat, lng }) => {
              setForm((prev) => ({ ...prev, lat: String(lat), lng: String(lng) }));
              setErrors((prev) => ({ ...prev, location: undefined }));
            }}
            areas={(areas ?? []).filter((a) => a._id !== editingId)}
            radiusKm={Number(form.radiusKm)}
            focusZoom={9}
          />
          {errors.location && <p className="field-error">{errors.location}</p>}

          <div className="row mt">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Add area'}
            </button>
            {editingId && (
              <button type="button" className="btn btn-ghost" onClick={reset}>
                Cancel
              </button>
            )}
          </div>
        </form>

        <section className="card">
          <h2>All areas ({areas?.length ?? 0})</h2>
          <ErrorMessage error={error} onRetry={reload} />
          {loading && !areas && <Spinner />}
          {areas?.length === 0 && <EmptyState title="No watch areas yet">Add the first protected area using the form.</EmptyState>}
          <ul className="area-list">
            {areas?.map((area) => (
              <li key={area._id} className={editingId === area._id ? 'editing' : ''}>
                <div>
                  <strong>{area.name}</strong>
                  <div className="small muted">
                    {labelFor(AREA_TYPE_MAP, area.type)} · {area.state || 'n/a'} · {area.radiusKm} km radius
                  </div>
                </div>
                <span className={`badge protection-${area.protectionLevel}`}>{area.protectionLevel}</span>
                <div className="row">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEdit(area)}>
                    Edit
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm danger-text" onClick={() => handleDelete(area)}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
