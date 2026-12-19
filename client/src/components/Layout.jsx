import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { publicApi } from '../api/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Notice } from './Feedback.jsx';
import { Foliage } from './Foliage.jsx';
import { Icon } from './Icon.jsx';

const RANGER_NAV = [
  ['/scan', 'Scan', 'search'],
  ['/watchlist', 'Watchlist', 'eye'],
  ['/dashboard', 'Dashboard', 'grid'],
  ['/queue', 'Rangers', 'shield'],
  ['/areas', 'Boundaries', 'map'],
  ['/report', 'Report', 'camera'],
];

const CITIZEN_NAV = [
  ['/scan', 'Scan', 'search'],
  ['/watchlist', 'Watchlist', 'eye'],
  ['/report', 'Report', 'camera'],
  ['/my-reports', 'My reports', 'list'],
];

/** Polls the API health endpoint so the header can show Live / Offline. */
function useApiStatus(intervalMs = 30_000) {
  const [online, setOnline] = useState(null);
  useEffect(() => {
    let cancelled = false;
    const check = () =>
      publicApi
        .health()
        .then((h) => !cancelled && setOnline(h?.status === 'ok'))
        .catch(() => !cancelled && setOnline(false));
    check();
    const timer = setInterval(check, intervalMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [intervalMs]);
  return online;
}

export function Layout() {
  const { user, isRanger, logout, sessionExpired } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const online = useApiStatus();
  const nav = user ? (isRanger ? RANGER_NAV : CITIZEN_NAV) : [];
  const close = () => setMenuOpen(false);

  const handleLogout = () => {
    logout();
    close();
    navigate('/');
  };

  return (
    <div className="app-shell">
      <Foliage density="light" />
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="icon-btn back-btn" aria-label="Back to the home page">
            <Icon name="arrowLeft" />
          </Link>
          <Link to={user ? '/scan' : '/'} className="brand">
            <span className="brand-mark" aria-hidden="true">
              <Icon name="tree" size={20} />
            </span>
            <span>
              Van<span className="brand-accent">Raksha</span>
            </span>
          </Link>

          <button
            type="button"
            className="menu-toggle"
            aria-expanded={menuOpen}
            aria-label="Toggle navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <Icon name={menuOpen ? 'x' : 'list'} size={22} />
          </button>

          <div className={`topbar-menu ${menuOpen ? 'open' : ''}`}>
            <nav className="nav" aria-label="Main">
              {nav.map(([to, label, icon]) => (
                <NavLink key={to} to={to} onClick={close} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                  <Icon name={icon} size={17} />
                  {label}
                </NavLink>
              ))}
            </nav>

            <div className="topbar-right">
              <span className={`live-dot ${online === false ? 'offline' : ''}`} title={online === false ? 'API unreachable' : 'API connected'}>
                <i />
                {online === false ? 'Offline' : 'Live'}
              </span>
              {user ? (
                <>
                  <span className="user-chip">
                    <span className={`role-pill role-${user.role}`}>{user.role === 'ranger' ? 'Officer' : 'Citizen'}</span>
                    {user.name}
                  </span>
                  <button type="button" className="chip-btn" onClick={handleLogout}>
                    <Icon name="logout" size={16} /> Sign out
                  </button>
                </>
              ) : (
                <>
                  <Link to="/login?as=citizen" className="chip-btn" onClick={close}>
                    <Icon name="user" size={16} /> Citizen sign-in
                  </Link>
                  <Link to="/login?as=officer" className="chip-btn" onClick={close}>
                    <Icon name="key" size={16} /> Officer sign-in
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="main">
        {sessionExpired && !user && (
          <Notice tone="warning">
            Your session has expired. <Link to="/login">Sign in again</Link> to continue.
          </Notice>
        )}
        <Outlet />
      </main>
    </div>
  );
}
