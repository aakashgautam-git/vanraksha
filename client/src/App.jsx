import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Spinner } from './components/Feedback.jsx';
import { Layout } from './components/Layout.jsx';
import { ProtectedRoute } from './components/ProtectedRoute.jsx';
import Login from './pages/Login.jsx';
import NotFound from './pages/NotFound.jsx';
import Register from './pages/Register.jsx';

// Pages (and the map library most of them use) load on demand.
const Landing = lazy(() => import('./pages/Landing.jsx'));
const Scan = lazy(() => import('./pages/Scan.jsx'));
const Watchlist = lazy(() => import('./pages/Watchlist.jsx'));
const WatchDetail = lazy(() => import('./pages/WatchDetail.jsx'));
const ReportIncident = lazy(() => import('./pages/ReportIncident.jsx'));
const MyReports = lazy(() => import('./pages/MyReports.jsx'));
const IncidentDetail = lazy(() => import('./pages/IncidentDetail.jsx'));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const IncidentQueue = lazy(() => import('./pages/IncidentQueue.jsx'));
const WatchAreas = lazy(() => import('./pages/WatchAreas.jsx'));

export default function App() {
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route index element={<Landing />} />

        <Route element={<Layout />}>
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />

          <Route element={<ProtectedRoute />}>
            <Route path="scan" element={<Scan />} />
            <Route path="watchlist" element={<Watchlist />} />
            <Route path="watchlist/:id" element={<WatchDetail />} />
            <Route path="report" element={<ReportIncident />} />
            <Route path="incidents/:id" element={<IncidentDetail />} />
          </Route>

          <Route element={<ProtectedRoute roles={['citizen']} />}>
            <Route path="my-reports" element={<MyReports />} />
          </Route>

          <Route element={<ProtectedRoute roles={['ranger']} />}>
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="queue" element={<IncidentQueue />} />
            <Route path="areas" element={<WatchAreas />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
