import React, { Suspense, useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { useTranslation } from 'react-i18next';
import CinematicLanding from './pages/CinematicLanding';
import ComingSoon from './pages/ComingSoon';
import apiClient from './services/api';
import './i18n/config';

// Previous landing kept reachable at /classic while the cinematic one settles.
const UniverseLanding = React.lazy(() => import('./pages/UniverseLanding'));
// Everything behind the landing loads on demand, so the first visit only pays
// for the cinematic page (Lighthouse: smaller main bundle, faster LCP/TBT).
const Navbar = React.lazy(() => import('./components/Navbar'));
const Dashboard = React.lazy(() => import('./pages/Dashboard'));
const Studio = React.lazy(() => import('./pages/Studio'));
const WebsiteBuilder = React.lazy(() => import('./pages/WebsiteBuilder'));
const Game3DBuilder = React.lazy(() => import('./pages/Game3DBuilder'));
const PlayableGamePage = React.lazy(() => import('./pages/PlayableGamePage'));
const Jobs = React.lazy(() => import('./pages/Jobs'));
const Projects = React.lazy(() => import('./pages/Projects'));
const Auth = React.lazy(() => import('./pages/Auth'));
const PreOrder = React.lazy(() => import('./pages/PreOrder'));
const LaunchPage = React.lazy(() => import('./pages/LaunchPage'));

const theme = createTheme({
  palette: {
    mode: 'dark',
    primary: { main: '#22d3ee' },
    secondary: { main: '#8b5cf6' },
    background: { default: '#04060f', paper: '#0b1026' },
  },
});

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  if (apiClient.getToken()) return <>{children}</>;
  const redirect = encodeURIComponent(location.pathname + location.search);
  return <Navigate to={`/login?redirect=${redirect}`} replace />;
}

function AppRoutes() {
  const location = useLocation();
  const isPublicSurface = ['/', '/classic', '/preorder', '/launch', '/earn-credits', '/terms'].includes(location.pathname);

  return (
    <>
      {!isPublicSurface && (
        <Suspense fallback={null}>
          <Navbar />
        </Suspense>
      )}
      <Suspense fallback={<div className="route-loading" aria-busy="true" style={{ minHeight: '100vh', background: '#04060f' }} />}>
      <Routes>
        <Route path="/" element={<CinematicLanding />} />
        <Route path="/classic" element={<UniverseLanding />} />
        <Route path="/earn-credits" element={<ComingSoon kind="earn" />} />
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
      </Suspense>
    </>
  );
}

function App() {
  const { i18n } = useTranslation();
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const lang = localStorage.getItem('language') || 'en';
    i18n.changeLanguage(lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
    setIsLoading(false);
  }, [i18n]);

  if (isLoading) return null;

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Router>
        <AppRoutes />
      </Router>
    </ThemeProvider>
  );
}

export default App;
