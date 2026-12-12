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

const palette = {
  mode: 'dark' as const,
  primary: { main: '#22d3ee' },
  secondary: { main: '#8b5cf6' },
  background: { default: '#04060f', paper: '#0b1026' },
};

const DirectionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { i18n } = useTranslation();
  const direction = directionOf(i18n.language);
  const theme = useMemo(
    () =>
      createTheme({
        direction,
        palette,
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
