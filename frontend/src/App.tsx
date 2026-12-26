import React, { Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import CssBaseline from '@mui/material/CssBaseline';
import apiClient from './services/api';
import './i18n/config';
import DirectionProvider from './i18n/DirectionProvider';
import AuthModalGate from './components/auth/AuthModalGate';
import GuideMount from './components/guide/GuideMount';
import PlusGate from './components/plus/PlusGate';
import CineLoader from './components/cinematic/sections/CineLoader';
import { sectionForPath } from './components/cinematic/sections/sections';
import { UiSounds } from './components/cinematic/fx/SoundControls';
import WorldEntry from './components/world/WorldEntry';
import { SITE_PAGE_ROUTES } from './components/legal/legalDocs';
import type { PlusFeature } from './services/credits';
import StudioHome from './studio/StudioHome';
import ExploreMode from './explore/ExploreMode';
import type { ShowcaseWorld } from './showcase/worldShowcase';
import GuestGateModal from './explore/GuestGateModal';
import { actionsLocked } from './explore/guest';
import { CAMPAIGN_MODE } from './launch/campaign';

// Home is the calm studio page (src/studio); the glass orbit home is at /glass, the scroll flight at /journey,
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
const UserAgreement = React.lazy(() => import('./pages/Terms').then((m) => ({ default: m.UserAgreement })));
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
// Cinematic universe and its world pages (planet dive in, zoom back out).
// The previous glass/orbit home stays at /glass (owner, 2026-12-23: the home is now the calm studio page).
const GlassLanding = React.lazy(() => import('./pages/GlassLanding'));
const UniversePage = React.lazy(() => import('./cosmos/UniversePage'));
const WorldPage = React.lazy(() => import('./cosmos/WorldPage'));

/**
 * A studio page. While actions are locked (launch campaign: everyone; otherwise
 * signed-out visitors) it opens in explore mode: every world and button is
 * there, but nothing runs. Signed-in users outside the campaign see the page as
 * before, behind its Plus gate when it has one.
 */
function StudioGate({ children, feature, world }: { children: React.ReactNode; feature?: PlusFeature; world?: ShowcaseWorld }) {
  if (actionsLocked(apiClient.getToken())) return <ExploreMode world={world}>{children}</ExploreMode>;
  return feature ? <PlusGate feature={feature}>{children}</PlusGate> : <>{children}</>;
}

/** /studio is open to all, except its game builder (?type=game), which is a Plus feature. */
function StudioRoute() {
  const { search } = useLocation();
  const type = new URLSearchParams(search).get('type');
  return <StudioGate feature={type === 'game' ? 'game_build' : undefined} world={type === 'game' ? 'game' : 'image'}><Studio /></StudioGate>;
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  if (CAMPAIGN_MODE) return <Navigate to="/launch" replace />;
  if (apiClient.getToken()) return <>{children}</>;
  const redirect = encodeURIComponent(location.pathname + location.search);
  return <Navigate to={`/login?redirect=${redirect}`} replace />;
}

const PUBLIC_SURFACES = ['/', '/studio-home', '/glass', '/plus', '/pricing', '/journey', '/classic', '/preorder', '/launch', '/login', '/universe', ...SITE_PAGE_ROUTES];
const isCosmosPath = (p: string) => p === '/universe' || p.startsWith('/world/');

function AppRoutes() {
  const location = useLocation();
  const isPublicSurface = PUBLIC_SURFACES.includes(location.pathname) || location.pathname.startsWith('/world/');
  // Route chunks load behind a cinematic "loading sector" card in the colour of the section being entered.
  const fallback = location.pathname === '/' || location.pathname === '/journey' || location.pathname === '/classic' || isCosmosPath(location.pathname)
    ? <div className="route-loading" aria-busy="true" style={{ minHeight: '100vh', background: '#04060f' }} />
    : <div className="route-loading"><CineLoader variant="page" section={sectionForPath(location.pathname, location.search)} /></div>;

  const routes = (
    <Suspense fallback={fallback}>
      <Routes>
        {/* "/" is the mobile Home on the web (2026-12-25): orbit of planets, each a zoom into its world. */}
        <Route path="/" element={<UniversePage home />} />
        {/* The calm studio home (PR #266) stays one click away. */}
        <Route path="/studio-home" element={<StudioHome />} />
        <Route path="/glass" element={<Suspense fallback={null}><GlassLanding /></Suspense>} />
        <Route path="/journey" element={<CinematicLanding />} />
        <Route path="/classic" element={<Suspense fallback={null}><UniverseLanding /></Suspense>} />
        <Route path="/earn-credits" element={<EarnCredits />} />
        <Route path="/plus" element={<Plus />} />
        <Route path="/pricing" element={<Plus />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/user-agreement" element={<UserAgreement />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/roadmap" element={<Navigate to="/about#roadmap" replace />} />
        <Route path="/contact" element={<ContactUs />} />
        <Route path="/support" element={<SupportPage />} />
        <Route path="/investors" element={<InvestorsPage />} />
        <Route path="/developers" element={<DevelopersPage />} />
        <Route path="/partners" element={<PartnersPage />} />
        <Route path="/preorder" element={<PreOrder />} />
        <Route path="/launch" element={<LaunchPage />} />
        <Route path="/universe" element={<UniversePage />} />
        <Route path="/world/:key" element={<WorldPage />} />
        <Route path="/login" element={CAMPAIGN_MODE ? <Navigate to="/launch" replace /> : <Auth />} />
        <Route path="/signup" element={<Navigate to={CAMPAIGN_MODE ? '/launch' : '/login?mode=signup'} replace />} />
        <Route path="/dashboard" element={<StudioGate><Dashboard /></StudioGate>} />
        <Route path="/studio" element={<StudioRoute />} />
        <Route path="/website-builder" element={<StudioGate world="web" feature="website_build"><WebsiteBuilder /></StudioGate>} />
        <Route path="/studio/3d" element={<StudioGate world="game" feature="game_build"><Game3DBuilder /></StudioGate>} />
        <Route path="/studio/video" element={<StudioGate world="video"><VideoStudio /></StudioGate>} />
        <Route path="/studio/audio" element={<StudioGate world="audio"><AudioStudio /></StudioGate>} />
        <Route path="/studio/character" element={<StudioGate world="character"><CharacterStudio /></StudioGate>} />
        {/* 3D models are free with credits (owner rule 2026-12-23); the server enforces every gate. */}
        <Route path="/studio/asset3d" element={<StudioGate world="threeD"><AssetStudio /></StudioGate>} />
        <Route path="/play/:jobId" element={<ProtectedRoute><PlayableGamePage /></ProtectedRoute>} />
        <Route path="/jobs" element={<StudioGate><Jobs /></StudioGate>} />
        <Route path="/projects" element={<StudioGate><Projects /></StudioGate>} />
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
      {/* A world opened from a home planet arrives through that planet (pairs with the home orbit fly-in). */}
      <WorldEntry />
      {/* Platform-wide interface sounds (hover / click), unlocked by the first gesture. */}
      <UiSounds />
      {/* Sign-in modal: any component can open it with openAuthModal(). */}
      <AuthModalGate />
      {/* Explore / campaign lock: "Coming soon — register for early access" (or sign up free). */}
      <GuestGateModal />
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
