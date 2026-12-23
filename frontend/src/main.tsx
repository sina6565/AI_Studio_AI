import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { IS_DEMO_BUILD } from './demo/config';
import './i18n/config';
// Self-hosted brand fonts (OFL) — no third-party font CDN at runtime.
import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/600.css';
import '@fontsource/space-grotesk/700.css';
import '@fontsource/vazirmatn/400.css';
import '@fontsource/vazirmatn/500.css';
import '@fontsource/vazirmatn/700.css';
import '@fontsource/vazirmatn/900.css';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource/orbitron/600.css';
import '@fontsource/orbitron/800.css';
import '@fontsource/orbitron/900.css';

// `vite build --mode demo` (GitHub Pages) renders the static public demo. It is a
// separate lazy chunk, so the normal app never downloads it.
const DemoApp = React.lazy(() => import('./demo/DemoApp'));

const root = ReactDOM.createRoot(document.getElementById('root')!);
root.render(
  <React.StrictMode>
    {IS_DEMO_BUILD ? <React.Suspense fallback={null}><DemoApp /></React.Suspense> : <App />}
  </React.StrictMode>,
);
