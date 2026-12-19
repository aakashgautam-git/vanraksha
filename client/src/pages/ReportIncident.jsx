import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { incidentApi, watchAreaApi } from '../api/index.js';
import { FormField } from '../components/FormField.jsx';
import { LocationPicker } from '../components/Maps.jsx';
import { useApi } from '../hooks/useApi.js';
import { useDebouncedValue } from '../hooks/useDebouncedValue.js';
import { CATEGORIES } from '../utils/constants.js';
import { fieldErrorsFrom, PHOTO_TYPES, validateIncidentForm } from '../utils/validation.js';

const EMPTY = { title: '', category: '', description: '', estimatedAreaHa: '', locationName: '', lat: '', lng: '' };

/** Asks the API whether the chosen point lies inside a protected area. */
function useAreaCheck(point) {
  const debounced = useDebouncedValue(point, 500);
  const [result, setResult] = useState({ point: null, area: null, failed: false });

  useEffect(() => {
    if (!debounced) return undefined;
    const controller = new AbortController();
    watchAreaApi
      .check(debounced.lat, debounced.lng, { signal: controller.signal })
      .then((area) => setResult({ point: debounced, area, failed: false }))
      .catch((err) => {
        if (err.name !== 'CanceledError') setResult({ point: debounced, area: null, failed: true });
      });
    return () => controller.abort();
  }, [debounced]);

  // Only trust a result that belongs to the current point.
  return point && result.point === debounced && debounced === point ? result : null;
}

export default function ReportIncident() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // "Report here" on a watched area pre-fills its coordinates.
  const [form, setForm] = useState(() => ({
    ...EMPTY,
    lat: searchParams.get('lat') ?? '',
    lng: searchParams.get('lng') ?? '',
  }));
  const [photo, setPhoto] = useState(null);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [locating, setLocating] = useState(false);
  const areas = useApi(() => watchAreaApi.list(), []);

  const lat = form.lat === '' ? NaN : Number(form.lat);
  const lng = form.lng === '' ? NaN : Number(form.lng);
  const point = useMemo(
    () => (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null),
    [lat, lng],
  );
  const areaCheck = useAreaCheck(point);

  const previewUrl = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => previewUrl && URL.revokeObjectURL(previewUrl), [previewUrl]);

  const setField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    // Coordinates share one "location" error; editing any field dismisses the banner.
    const errorKey = field === 'lat' || field === 'lng' ? 'location' : field;
    setErrors((prev) => ({ ...prev, [errorKey]: undefined }));
    setFormError(null);
  };
  const update = (field) => (event) => setField(field, event.target.value);

  const setLocation = ({ lat: newLat, lng: newLng }) => {
    setForm((prev) => ({ ...prev, lat: String(newLat), lng: String(newLng) }));
    setErrors((prev) => ({ ...prev, location: undefined }));
    setFormError(null);
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setErrors((prev) => ({ ...prev, location: 'Your browser does not support location access' }));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocation({ lat: Number(coords.latitude.toFixed(5)), lng: Number(coords.longitude.toFixed(5)) });
        setLocating(false);
      },
      () => {
        setErrors((prev) => ({ ...prev, location: 'Could not get your location. Tap the map instead.' }));
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = validateIncidentForm({ ...form, photo });
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setFormError('Please fix the highlighted fields.');
      return;
    }

    const body = new FormData();
    for (const [key, value] of Object.entries(form)) {
      if (String(value).trim() !== '') body.append(key, String(value).trim());
    }
    if (photo) body.append('photo', photo);

    setSubmitting(true);
    setFormError(null);
    try {
      const incident = await incidentApi.create(body);
      navigate(`/incidents/${incident._id}`, { state: { justFiled: true } });
    } catch (err) {
      setErrors(fieldErrorsFrom(err));
      setFormError(err.message);
      setSubmitting(false);
    }
  };

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Report an incident</h1>
          <p className="muted">Tell rangers what you saw and where. Your report goes straight to their queue.</p>
        </div>
      </header>

      <form className="report-layout" onSubmit={handleSubmit} noValidate>
        <section className="card">
          {formError && (
            <div className="alert alert-error" role="alert">
              {formError}
            </div>
          )}

          <FormField label="What is happening?" required error={errors.category}>
            {(props) => (
              <div className="category-picker" role="radiogroup" aria-describedby={props['aria-describedby']}>
                {CATEGORIES.map((category) => (
                  <label key={category.value} className={`category-option ${form.category === category.value ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name="category"
                      value={category.value}
                      checked={form.category === category.value}
                      onChange={update('category')}
                    />
                    <span aria-hidden="true">{category.icon}</span>
                    {category.label}
                  </label>
                ))}
              </div>
            )}
          </FormField>

          <FormField label="Short title" required error={errors.title}>
            {(props) => (
              <input {...props} maxLength={120} placeholder="e.g. Trucks loading logs near the check-post" value={form.title} onChange={update('title')} />
            )}
          </FormField>

          <FormField
            label="Description"
            required
            error={errors.description}
            hint={`${form.description.trim().length}/2000 characters. When did you see it, how many people or vehicles?`}
          >
            {(props) => <textarea {...props} rows={5} maxLength={2000} value={form.description} onChange={update('description')} />}
          </FormField>

          <div className="grid-2">
            <FormField label="Estimated area affected (hectares)" error={errors.estimatedAreaHa} hint="1 ha ≈ a football field and a half">
              {(props) => (
                <input {...props} type="number" min="0" max="10000" step="0.1" value={form.estimatedAreaHa} onChange={update('estimatedAreaHa')} />
              )}
            </FormField>
            <FormField label="Nearest landmark or village" error={errors.locationName}>
              {(props) => <input {...props} maxLength={120} value={form.locationName} onChange={update('locationName')} />}
            </FormField>
          </div>

          <FormField label="Photo" error={errors.photo} hint="Optional. JPEG, PNG or WebP, up to 5 MB.">
            {(props) => (
              <input
                {...props}
                type="file"
                accept={PHOTO_TYPES.join(',')}
                onChange={(e) => {
                  setPhoto(e.target.files?.[0] ?? null);
                  setErrors((prev) => ({ ...prev, photo: undefined }));
                }}
              />
            )}
          </FormField>
          {previewUrl && <img src={previewUrl} alt="Selected upload preview" className="photo-preview" />}
        </section>

        <section className="card">
          <div className="section-head">
            <h2>Location</h2>
            <button type="button" className="btn btn-secondary btn-sm" onClick={useMyLocation} disabled={locating}>
              {locating ? 'Locating…' : '📍 Use my location'}
            </button>
          </div>
          <p className="muted small">Tap the map to drop a pin. Shaded circles are protected areas.</p>
          <LocationPicker value={point} onChange={setLocation} areas={areas.data ?? []} />

          <div className="grid-2">
            <FormField label="Latitude" required>
              {(props) => <input {...props} type="number" step="any" value={form.lat} onChange={update('lat')} />}
            </FormField>
            <FormField label="Longitude" required>
              {(props) => <input {...props} type="number" step="any" value={form.lng} onChange={update('lng')} />}
            </FormField>
          </div>
          {errors.location && <p className="field-error">{errors.location}</p>}

          {areaCheck && !areaCheck.failed && (
            <div className={`alert ${areaCheck.area ? 'alert-warning' : 'alert-info'}`} role="status">
              {areaCheck.area ? (
                <span>
                  This spot is inside <strong>{areaCheck.area.name}</strong> ({areaCheck.area.protectionLevel} protection).
                  Your report will be prioritised.
                </span>
              ) : (
                <span>This spot is outside the protected areas we watch. Rangers will still review it.</span>
              )}
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={submitting}>
            {submitting ? 'Sending report…' : 'Submit report'}
          </button>
        </section>
      </form>
    </div>
  );
}
