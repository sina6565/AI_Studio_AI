import React, { useMemo } from 'react';
import { CacheProvider } from '@emotion/react';
import createCache from '@emotion/cache';
import { prefixer } from 'stylis';
import rtlPlugin from 'stylis-plugin-rtl';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';
import { directionOf } from './language';

// Two Emotion caches: the RTL one flips every MUI margin/padding/position
// (left ↔ right) so Persian gets a truly mirrored layout, not just text-align.
const ltrCache = createCache({ key: 'mui', prepend: true });
const rtlCache = createCache({ key: 'muirtl', stylisPlugins: [prefixer, rtlPlugin], prepend: true });

// Brand palette (2026-12): gold glow primary, neon-blue secondary, deep-space surfaces.
const palette = {
  mode: 'dark' as const,
  primary: { main: '#f5b83d', light: '#ffe39a', dark: '#c9821a', contrastText: '#1d1204' },
  secondary: { main: '#4fc3ff', contrastText: '#03121d' },
  background: { default: '#040617', paper: '#0c1230' },
  divider: 'rgba(140, 180, 255, 0.16)',
};

const components = {
  MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
  MuiButton: {
    styleOverrides: {
      root: { borderRadius: 12, textTransform: 'none' as const, fontWeight: 700 },
      containedPrimary: {
        background: 'linear-gradient(135deg, #ffe7a3 0%, #f8c04f 38%, #e79a22 72%, #ffd77a 100%)',
        color: '#1d1204',
        boxShadow: '0 8px 24px rgba(245, 184, 61, 0.3)',
      },
    },
  },
  MuiOutlinedInput: { styleOverrides: { root: { borderRadius: 12 } } },
};

const DirectionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { i18n } = useTranslation();
  const direction = directionOf(i18n.language);
  const theme = useMemo(
    () =>
      createTheme({
        direction,
        palette,
        components,
        shape: { borderRadius: 14 },
        typography: {
          fontFamily:
            direction === 'rtl'
              ? "'Vazirmatn', 'Space Grotesk', system-ui, sans-serif"
              : "'Space Grotesk', 'Vazirmatn', system-ui, sans-serif",
        },
      }),
    [direction],
  );
  return (
    <CacheProvider value={direction === 'rtl' ? rtlCache : ltrCache}>
      <ThemeProvider theme={theme}>{children}</ThemeProvider>
    </CacheProvider>
  );
};

export default DirectionProvider;
