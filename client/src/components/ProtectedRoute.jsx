import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { Spinner } from './Feedback.jsx';

/**
 * Guards nested routes. Unauthenticated users go to /login (and come back
 * afterwards); signed-in users without the right role are sent home.
 * This is only UX: the API enforces the same rules on every request.
 */
export function ProtectedRoute({ roles }) {
  const { user, initializing } = useAuth();
  const location = useLocation();

  if (initializing) return <Spinner label="Checking your session…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles && !roles.includes(user.role)) {
    return <Navigate to={user.role === 'ranger' ? '/dashboard' : '/my-reports'} replace />;
  }
  return <Outlet />;
}
