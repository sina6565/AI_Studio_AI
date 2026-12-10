import React, { Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import CssBaseline from '@mui/material/CssBaseline';
import Navbar from './components/Navbar';
import Dashboard from './pages/Dashboard';
import Studio from './pages/Studio';
import WebsiteBuilder from './pages/WebsiteBuilder';
import Game3DBuilder from './pages/Game3DBuilder';
import PlayableGamePage from './pages/PlayableGamePage';
import Jobs from './pages/Jobs';
import Projects from './pages/Projects';
import Auth from './pages/Auth';
import CinematicLanding from './pages/CinematicLanding';
import ComingSoon from './pages/ComingSoon';
import PreOrder from './pages/PreOrder';
import LaunchPage from './pages/LaunchPage';
import EarnCredits from './pages/EarnCredits';
import Plus from './pages/Plus';
import apiClient from './services/api';
import './i18n/config';
import DirectionProvider from './i18n/DirectionProvider';

// Previous landing kept reachable at /classic while the cinematic one settles.
const UniverseLanding = React.lazy(() => import('./pages/UniverseLanding'));

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  if (apiClient.getToken()) return <>{children}</>;
  const redirect = encodeURIComponent(location.pathname + location.search);
  return <Navigate to={`/login?redirect=${redirect}`} replace />;
}

function AppRoutes() {
  const location = useLocation();
  const isPublicSurface = ['/', '/classic', '/preorder', '/launch', '/terms'].includes(location.pathname);

  return (
    <>
      {!isPublicSurface && <Navbar />}
      <Routes>
        <Route path="/" element={<CinematicLanding />} />
        <Route path="/classic" element={<Suspense fallback={null}><UniverseLanding /></Suspense>} />
        <Route path="/earn-credits" element={<EarnCredits />} />
        <Route path="/plus" element={<Plus />} />
        <Route path="/pricing" element={<Plus />} />
        <Route path="/terms" element={<ComingSoon kind="terms" />} />
        <Route path="/preorder" element={<PreOrder />} />
        <Route path="/launch" element={<LaunchPage />} />
        <Route path="/login" element={<Auth />} />
        <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="/studio" element={<ProtectedRoute><Studio /></ProtectedRoute>} />
        <Route path="/website-builder" element={<ProtectedRoute><WebsiteBuilder /></ProtectedRoute>} />
        <Route path="/studio/3d" element={<ProtectedRoute><Game3DBuilder /></ProtectedRoute>} />
        <Route path="/play/:jobId" element={<ProtectedRoute><PlayableGamePage /></ProtectedRoute>} />
        <Route path="/jobs" element={<ProtectedRoute><Jobs /></ProtectedRoute>} />
        <Route path="/projects" element={<ProtectedRoute><Projects /></ProtectedRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

function App() {
  // Language (English by default, ?lang=fa or the saved toggle choice for
  // Persian) and <html dir> are resolved in ./i18n/config before first paint.
  return (
    <DirectionProvider>
      <CssBaseline />
      <Router>
        <AppRoutes />
      </Router>
    </DirectionProvider>
  );
}

export default App;
