import React, { useMemo } from 'react';
import { ThemeProvider, createTheme, useTheme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';
import SiteFooter from '../components/cinematic/SiteFooter';
import StudioNav from './StudioNav';
import './studio.css';
import './pages.css';

/**
 * Shell for product pages in the studio system (Plus / pricing): the studio
 * nav, a calm serif hero, the page body on the ink background, and the footer.
 * MUI controls inside get a matching dark theme (gold primary, warm text).
 */
const StudioPage: React.FC<{ eyebrow: string; title: string; lead?: string; children: React.ReactNode; testId?: string; active?: string }> = ({ eyebrow, title, lead, children, testId, active }) => {
  const { i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const outer = useTheme();
  const theme = useMemo(() => createTheme({
    direction: outer.direction,
    palette: {
      mode: 'dark',
      primary: { main: '#f2c25c', contrastText: '#1a1204' },
      success: { main: '#7fd3a1' },
      background: { default: '#060a24', paper: '#0a1034' },
      text: { primary: '#f4efe6', secondary: '#b3ac9f' },
      divider: 'rgba(170, 190, 255, .12)',
    },
    shape: { borderRadius: 14 },
    typography: { fontFamily: fa ? "'Vazirmatn', system-ui, sans-serif" : "'Space Grotesk', system-ui, sans-serif", button: { textTransform: 'none', fontWeight: 600 } },
  }), [outer.direction, fa]);
  return (
    <main className={`sx sxp ${fa ? 'is-fa' : 'is-en'}`} data-testid={testId}>
      <StudioNav active={active} />
      <header className="sx-wrap sxp-hero">
        <p className="sx-eyebrow">{eyebrow}</p>
        <h1 className="sx-h1">{title}</h1>
        {lead && <p className="sx-lede">{lead}</p>}
      </header>
      <ThemeProvider theme={theme}>
        <div className="sx-wrap sxp-body">{children}</div>
      </ThemeProvider>
      <SiteFooter />
    </main>
  );
};

export default StudioPage;
