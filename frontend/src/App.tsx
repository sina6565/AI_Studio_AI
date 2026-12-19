import React, { Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import CssBaseline from '@mui/material/CssBaseline';
import GlassLanding from './pages/GlassLanding';
import apiClient from './services/api';
import './i18n/config';
import DirectionProvider from './i18n/DirectionProvider';
import AuthModalGate from './components/auth/AuthModalGate';
import GuideMount from './components/guide/GuideMount';
import PlusGate from './components/plus/PlusGate';
import CineLoader from './components/cinematic/sections/CineLoader';
import { sectionForPath } from './components/cinematic/sections/sections';
import { UiSounds } from './components/cinematic/fx/SoundControls';
import { SITE_PAGE_ROUTES } from './components/legal/legalDocs';

// Homepage v3 is GlassLanding; the scroll flight through the universe lives at /journey,
// the first landing at /classic.
const CinematicLanding = React.lazy(() => import('./pages/CinematicLanding'));
const UniverseLanding = React.lazy(() => import('./pages/UniverseLanding'));
// Everything behind the landing loads on demand, so the first visit only pays
// for the cinematic page (Lighthouse: smaller main bundle, faster LCP/TBT).
const AppShell = React.lazy(() => import('./components/shell/AppShell'));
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
const EarnCredits = React.lazy(() => import('./pages/EarnCredits'));
const Plus = React.lazy(() => import('./pages/Plus'));
const Terms = React.lazy(() => import('./pages/Terms'));
const Privacy = React.lazy(() => import('./pages/Terms').then((m) => ({ default: m.Privacy })));
const AboutPage = React.lazy(() => import('./pages/site/AboutPage'));
const ContactUs = React.lazy(() => import('./pages/site/ContactPage'));
const SupportPage = React.lazy(() => import('./pages/site/ContactPage').then((m) => ({ default: m.Support })));
const InvestorsPage = React.lazy(() => import('./pages/site/ContactPage').then((m) => ({ default: m.Investors })));
const DevelopersPage = React.lazy(() => import('./pages/site/ContactPage').then((m) => ({ default: m.Developers })));
const PartnersPage = React.lazy(() => import('./pages/site/ContactPage').then((m) => ({ default: m.Partners })));
const VideoStudio = React.lazy(() => import('./pages/VideoStudio'));
const AudioStudio = React.lazy(() => import('./pages/AudioStudio'));
const CharacterStudio = React.lazy(() => import('./pages/CharacterStudio'));
const AssetStudio = React.lazy(() => import('./pages/AssetStudio'));

/** /studio is open to all, except its game builder (?type=game), which is a Plus feature. */
function StudioRoute() {
  const { search } = useLocation();
  const type = new URLSearchParams(search).get('type');
  return type === 'game' ? <PlusGate feature="game_build"><Studio /></PlusGate> : <Studio />;
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  if (apiClient.getToken()) return <>{children}</>;
  const redirect = encodeURIComponent(location.pathname + location.search);
  return <Navigate to={`/login?redirect=${redirect}`} replace />;
}

const PUBLIC_SURFACES = ['/', '/journey', '/classic', '/preorder', '/launch', '/login', ...SITE_PAGE_ROUTES];

function AppRoutes() {
  const location = useLocation();
  const isPublicSurface = PUBLIC_SURFACES.includes(location.pathname);
  // Route chunks load behind a cinematic "loading sector" card in the colour of the section being entered.
  const fallback = location.pathname === '/' || location.pathname === '/journey' || location.pathname === '/classic'
    ? <div className="route-loading" aria-busy="true" style={{ minHeight: '100vh', background: '#04060f' }} />
    : <div className="route-loading"><CineLoader variant="page" section={sectionForPath(location.pathname, location.search)} /></div>;

  const routes = (
    <Suspense fallback={fallback}>
      <Routes>
        <Route path="/" element={<GlassLanding />} />
        <Route path="/journey" element={<CinematicLanding />} />
        <Route path="/classic" element={<Suspense fallback={null}><UniverseLanding /></Suspense>} />
        <Route path="/earn-credits" element={<EarnCredits />} />
        <Route path="/plus" element={<Plus />} />
        <Route path="/pricing" element={<Plus />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/roadmap" element={<Navigate to="/about#roadmap" replace />} />
        <Route path="/contact" element={<ContactUs />} />
        <Route path="/support" element={<SupportPage />} />
        <Route path="/investors" element={<InvestorsPage />} />
        <Route path="/developers" element={<DevelopersPage />} />
        <Route path="/partners" element={<PartnersPage />} />
        <Route path="/preorder" element={<PreOrder />} />
        <Route path="/launch" element={<LaunchPage />} />
        <Route path="/login" element={<Auth />} />
        <Route path="/signup" element={<Navigate to="/login?mode=signup" replace />} />
        <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="/studio" element={<ProtectedRoute><StudioRoute /></ProtectedRoute>} />
        <Route path="/website-builder" element={<ProtectedRoute><PlusGate feature="website_build"><WebsiteBuilder /></PlusGate></ProtectedRoute>} />
        <Route path="/studio/3d" element={<ProtectedRoute><PlusGate feature="game_build"><Game3DBuilder /></PlusGate></ProtectedRoute>} />
        <Route path="/studio/video" element={<ProtectedRoute><VideoStudio /></ProtectedRoute>} />
        <Route path="/studio/audio" element={<ProtectedRoute><AudioStudio /></ProtectedRoute>} />
        <Route path="/studio/character" element={<ProtectedRoute><CharacterStudio /></ProtectedRoute>} />
        <Route path="/studio/asset3d" element={<ProtectedRoute><PlusGate feature="asset_3d"><AssetStudio /></PlusGate></ProtectedRoute>} />
        <Route path="/play/:jobId" element={<ProtectedRoute><PlayableGamePage /></ProtectedRoute>} />
        <Route path="/jobs" element={<ProtectedRoute><Jobs /></ProtectedRoute>} />
        <Route path="/projects" element={<ProtectedRoute><Projects /></ProtectedRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );

  return (
    <>
      {isPublicSurface ? routes : (
        <Suspense fallback={fallback}>
          <AppShell>{routes}</AppShell>
        </Suspense>
      )}
      {/* Platform-wide interface sounds (hover / click), unlocked by the first gesture. */}
      <UiSounds />
      {/* Sign-in modal: any component can open it with openAuthModal(). */}
      <AuthModalGate />
      {/* SINA, the studio's guide: its own chunk, loaded once the page is idle. */}
      <GuideMount />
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
