import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FormField } from '../components/FormField.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { fieldErrorsFrom, validateRegisterForm } from '../utils/validation.js';

const EMPTY = { name: '', email: '', phone: '', password: '', confirmPassword: '', inviteCode: '' };

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY);
  const [isOfficer, setIsOfficer] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = validateRegisterForm(form);
    if (isOfficer && !form.inviteCode.trim()) found.inviteCode = 'Enter the invite code from your division office';
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    setFormError(null);
    try {
      const { confirmPassword: _confirm, inviteCode, ...details } = form;
      const user = await register({ ...details, inviteCode: isOfficer ? inviteCode : undefined });
      navigate(user.role === 'ranger' ? '/dashboard' : '/report', { replace: true });
    } catch (err) {
      setErrors(fieldErrorsFrom(err));
      setFormError(err.message);
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={handleSubmit} noValidate>
        <h1>Create an account</h1>
        <p className="muted">An account lets you follow what happens to every report you file.</p>

        {formError && (
          <div className="alert alert-error" role="alert">
            {formError}
          </div>
        )}

        <FormField label="Full name" required error={errors.name}>
          {(props) => <input {...props} autoComplete="name" value={form.name} onChange={update('name')} />}
        </FormField>
        <FormField label="Email" required error={errors.email}>
          {(props) => <input {...props} type="email" autoComplete="email" value={form.email} onChange={update('email')} />}
        </FormField>
        <FormField label="Phone" error={errors.phone} hint="Optional, so rangers can call you for directions">
          {(props) => <input {...props} type="tel" autoComplete="tel" value={form.phone} onChange={update('phone')} />}
        </FormField>
        <div className="grid-2">
          <FormField label="Password" required error={errors.password} hint="8+ characters with a letter and a number">
            {(props) => (
              <input {...props} type="password" autoComplete="new-password" value={form.password} onChange={update('password')} />
            )}
          </FormField>
          <FormField label="Confirm password" required error={errors.confirmPassword}>
            {(props) => (
              <input
                {...props}
                type="password"
                autoComplete="new-password"
                value={form.confirmPassword}
                onChange={update('confirmPassword')}
              />
            )}
          </FormField>
        </div>

        <label className="checkbox">
          <input type="checkbox" checked={isOfficer} onChange={(e) => setIsOfficer(e.target.checked)} />
          I am a forest department officer
        </label>
        {isOfficer && (
          <FormField label="Ranger invite code" required error={errors.inviteCode} hint="Demo code: RANGER-2026">
            {(props) => <input {...props} value={form.inviteCode} onChange={update('inviteCode')} />}
          </FormField>
        )}

        <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
        <p className="muted small center">
          Already registered? <Link to="/login">Sign in</Link>
        </p>
      </form>
    </div>
  );
}
