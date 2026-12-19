import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { FormField } from '../components/FormField.jsx';
import { Icon } from '../components/Icon.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const DEMO_CITIZEN = { email: 'citizen@vanraksha.in', password: 'Citizen@123' };
const DEMO_OFFICERS = [
  { name: 'Meera Nair', pin: '2468' },
  { name: 'Arjun Rao', pin: '1357' },
];

/**
 * Two ways in: officers type only their PIN; citizens use email + password.
 * `?as=officer` or `?as=citizen` (the top-bar links) opens the matching tab.
 */
export default function Login() {
  const { login, officerLogin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const mode = searchParams.get('as') === 'officer' ? 'officer' : 'citizen';
  const [form, setForm] = useState({ email: '', password: '', pin: '' });
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
    setError(null);
  };
  const switchMode = (next) => {
    setError(null);
    setSearchParams({ as: next }, { replace: true, state: location.state });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const pin = form.pin.trim();
    const missing = mode === 'officer' ? !pin : !form.email.trim() || !form.password;
    if (missing) {
      setError(mode === 'officer' ? 'Enter your officer PIN' : 'Enter your email and password');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const user =
        mode === 'officer'
          ? await officerLogin(pin)
          : await login({ email: form.email.trim(), password: form.password });
      const fallback = user.role === 'ranger' ? '/dashboard' : '/my-reports';
      navigate(location.state?.from?.pathname ?? fallback, { replace: true });
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={handleSubmit} noValidate>
        <div className="segmented" role="tablist" aria-label="Who is signing in">
          {[
            ['citizen', 'user', 'Citizen'],
            ['officer', 'shield', 'Officer'],
          ].map(([key, icon, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={mode === key}
              className={mode === key ? 'active' : ''}
              onClick={() => switchMode(key)}
            >
              <Icon name={icon} size={16} /> {label}
            </button>
          ))}
        </div>

        <h1>{mode === 'officer' ? 'Officer sign-in' : 'Citizen sign-in'}</h1>
        <p className="muted">
          {mode === 'officer'
            ? 'Forest department staff: enter your officer PIN to open the dashboard, ranger desk and boundaries.'
            : 'Sign in to scan forests, report incidents and follow what happens next.'}
        </p>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        {mode === 'officer' ? (
          <FormField label="Officer PIN" required hint="Issued by your division office. Too many wrong tries pauses sign-in for 15 minutes.">
            {(props) => (
              <input
                {...props}
                className="pin-input"
                type="password"
                autoComplete="current-password"
                maxLength={32}
                value={form.pin}
                onChange={update('pin')}
              />
            )}
          </FormField>
        ) : (
          <>
            <FormField label="Email" required>
              {(props) => (
                <input {...props} type="email" autoComplete="email" value={form.email} onChange={update('email')} />
              )}
            </FormField>
            <FormField label="Password" required>
              {(props) => (
                <input
                  {...props}
                  type="password"
                  autoComplete="current-password"
                  value={form.password}
                  onChange={update('password')}
                />
              )}
            </FormField>
          </>
        )}

        <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>

        {mode === 'citizen' && (
          <p className="muted small center">
            New here? <Link to="/register">Create an account</Link>
          </p>
        )}

        <div className="demo-box">
          <span className="small muted">Try the demo:</span>
          {mode === 'officer' ? (
            DEMO_OFFICERS.map((officer) => (
              <button
                key={officer.pin}
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setForm((prev) => ({ ...prev, pin: officer.pin }));
                  setError(null);
                }}
              >
                PIN {officer.pin} · {officer.name}
              </button>
            ))
          ) : (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setForm((prev) => ({ ...prev, ...DEMO_CITIZEN }))}
            >
              Citizen demo
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
