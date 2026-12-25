import React, { Suspense } from 'react';
import { HashRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import CssBaseline from '@mui/material/CssBaseline';
import DirectionProvider from '../i18n/DirectionProvider';
import GlassLanding from '../pages/GlassLanding';
import { registerDemoStrings } from './strings';
import DemoRibbon from './DemoRibbon';
import '../i18n/config';
import GuideMount from '../components/guide/GuideMount';
import GuestGateModal from '../explore/GuestGateModal';

const ShowcasePage = React.lazy(() => import('./ShowcasePage'));
const CinematicLanding = React.lazy(() => import('../pages/CinematicLanding'));
// Public site pages work in the demo too; contact forms show a demo notice instead of sending.
const AboutPage = React.lazy(() => import('../pages/site/AboutPage'));
const ContactUs = React.lazy(() => import('../pages/site/ContactPage'));
const SupportPage = React.lazy(() => import('../pages/site/ContactPage').then((m) => ({ default: m.Support })));
const InvestorsPage = React.lazy(() => import('../pages/site/ContactPage').then((m) => ({ default: m.Investors })));
const DevelopersPage = React.lazy(() => import('../pages/site/ContactPage').then((m) => ({ default: m.Developers })));
const PartnersPage = React.lazy(() => import('../pages/site/ContactPage').then((m) => ({ default: m.Partners })));
const LaunchPage = React.lazy(() => import('../pages/LaunchPage'));
const Terms = React.lazy(() => import('../pages/Terms'));
const Privacy = React.lazy(() => import('../pages/Terms').then((m) => ({ default: m.Privacy })));
const UserAgreement = React.lazy(() => import('../pages/Terms').then((m) => ({ default: m.UserAgreement })));

registerDemoStrings();

/**
 * The static public demo (GitHub Pages): the real homepage (glass landing v3,
 * with the scroll flight at /journey), then the
 * guided showcase. There is no backend here, so every route that would need one
 * (sign-in, dashboard, studio, pricing …) leads to the showcase instead.
 * Hash routing keeps deep links working on a static host without a 404 trick.
 */
function DemoLanding() {
  const navigate = useNavigate();
  return (
    <>
      <GlassLanding />
      <DemoRibbon onTry={() => navigate('/showcase')} />
    </>
  );
}

const fallback = <div aria-busy="true" style={{ minHeight: '100vh', background: '#04060f' }} />;

export default function DemoApp() {
  return (
    <DirectionProvider>
      <CssBaseline />
      <HashRouter>
        <Suspense fallback={fallback}>
          <Routes>
            <Route path="/" element={<DemoLanding />} />
            <Route path="/journey" element={<CinematicLanding />} />
            <Route path="/showcase" element={<ShowcasePage />} />
            <Route path="/launch" element={<LaunchPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/roadmap" element={<Navigate to="/about#roadmap" replace />} />
            <Route path="/contact" element={<ContactUs />} />
            <Route path="/support" element={<SupportPage />} />
            <Route path="/investors" element={<InvestorsPage />} />
            <Route path="/developers" element={<DevelopersPage />} />
            <Route path="/partners" element={<PartnersPage />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/user-agreement" element={<UserAgreement />} />
            <Route path="*" element={<Navigate to="/showcase" replace />} />
          </Routes>
        </Suspense>
        {/* SINA guide: no backend here, so every chip opens the showcase. */}
        <GuideMount routeFor={() => '/showcase'} />
        <GuestGateModal />
      </HashRouter>
    </DirectionProvider>
  );
}
