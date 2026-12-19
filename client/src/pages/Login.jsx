import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { FormField } from '../components/FormField.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const DEMO_ACCOUNTS = [
  { label: 'Ranger demo', email: 'ranger@vanraksha.in', password: 'Ranger@123' },
  { label: 'Citizen demo', email: 'citizen@vanraksha.in', password: 'Citizen@123' },
];

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const audience = searchParams.get('as'); // "officer" | "citizen" | null
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!form.email.trim() || !form.password) {
      setError('Enter your email and password');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const user = await login({ email: form.email.trim(), password: form.password });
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
        <h1>{audience === 'officer' ? 'Officer sign-in' : audience === 'citizen' ? 'Citizen sign-in' : 'Sign in'}</h1>
        <p className="muted">
          {audience === 'officer'
            ? 'Forest department staff: open the dashboard, ranger desk and boundaries.'
            : 'Sign in to scan forests, report incidents and follow what happens next.'}
        </p>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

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

        <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>

        <p className="muted small center">
          New here? <Link to="/register">Create an account</Link>
        </p>

        <div className="demo-box">
          <span className="small muted">Try a demo account:</span>
          {DEMO_ACCOUNTS.filter((a) => !audience || a.label.toLowerCase().startsWith(audience === 'officer' ? 'ranger' : 'citizen')).map((account) => (
            <button
              key={account.email}
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setForm({ email: account.email, password: account.password })}
            >
              {account.label}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
