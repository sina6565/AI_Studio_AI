import { createTheme, type Theme } from '@mui/material/styles';
import type { SectionIdentity } from './sections';

/**
 * MUI overrides that turn stock Paper/Button/Table/Chip/Progress into the
 * game-menu language of a section: bevelled panels with a lit edge in the
 * section colour, angular command buttons, HUD table heads and a segmented
 * energy bar for progress. Nested over the app theme, so direction (RTL),
 * fonts and the brand palette are kept.
 */
const BEVEL = 'polygon(14px 0, 100% 0, 100% calc(100% - 14px), calc(100% - 14px) 100%, 0 100%, 0 14px)';
const BEVEL_SM = 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)';
const DISPLAY = "'Orbitron', 'Space Grotesk', 'Vazirmatn', system-ui, sans-serif";

export function cineTheme(outer: Theme, id: SectionIdentity): Theme {
  const c = id.color;
  const a = id.accent;
  const mix = (pct: number) => `color-mix(in srgb, ${c} ${pct}%, transparent)`;
  const rtl = outer.direction === 'rtl';
  return createTheme(outer, {
    palette: {
      primary: { main: c, contrastText: '#120a02' },
      secondary: { main: a },
    },
    components: {
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundColor: 'rgba(6, 9, 26, 0.78)',
            backgroundImage: `linear-gradient(160deg, ${mix(14)}, rgba(6, 9, 26, 0) 46%), linear-gradient(0deg, rgba(255,255,255,0.015), rgba(255,255,255,0.015))`,
            border: `1px solid ${mix(34)}`,
            boxShadow: `inset 0 0 0 1px rgba(255,255,255,0.03), inset 0 0 40px ${mix(8)}, 0 18px 50px rgba(0,0,0,0.45)`,
            backdropFilter: 'blur(10px)',
            borderRadius: 0,
            clipPath: BEVEL,
          },
        },
      },
      MuiCard: { styleOverrides: { root: { overflow: 'hidden' } } },
      MuiButton: {
        styleOverrides: {
          root: {
            borderRadius: 2,
            fontWeight: 700,
            letterSpacing: rtl ? 0 : '0.04em',
            clipPath: BEVEL_SM,
            transition: 'box-shadow .2s ease, transform .15s ease, background .2s ease',
            '&:hover': { transform: 'translateY(-1px)' },
          },
          containedPrimary: {
            background: `linear-gradient(135deg, ${a} 0%, ${c} 55%, ${c} 100%)`,
            color: '#120a02',
            boxShadow: `0 0 22px ${mix(40)}`,
            '&:hover': { boxShadow: `0 0 32px ${mix(60)}`, background: `linear-gradient(135deg, #fff 0%, ${a} 30%, ${c} 100%)` },
          },
          outlined: { borderColor: mix(60), color: a, '&:hover': { borderColor: c, background: mix(12) } },
          text: { color: a },
        },
      },
      MuiLinearProgress: {
        styleOverrides: {
          root: {
            height: 8,
            borderRadius: 0,
            backgroundColor: 'rgba(255,255,255,0.06)',
            WebkitMaskImage: 'repeating-linear-gradient(90deg, #000 0 10px, transparent 10px 13px)',
            maskImage: 'repeating-linear-gradient(90deg, #000 0 10px, transparent 10px 13px)',
          },
          bar: { background: `linear-gradient(90deg, ${c}, ${a})`, boxShadow: `0 0 12px ${c}` },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: { borderRadius: 2, fontWeight: 700, letterSpacing: rtl ? 0 : '0.06em', clipPath: BEVEL_SM },
          colorDefault: { background: mix(16), color: a, border: `1px solid ${mix(40)}` },
        },
      },
      MuiTableContainer: { styleOverrides: { root: { background: 'transparent' } } },
      MuiTableCell: {
        styleOverrides: {
          root: { borderColor: 'rgba(140, 180, 255, 0.12)' },
          head: {
            fontFamily: DISPLAY, fontSize: rtl ? 13 : 11, fontWeight: 800, letterSpacing: rtl ? 0 : '0.14em', textTransform: 'uppercase',
            color: a, background: `linear-gradient(180deg, ${mix(16)}, transparent)`, borderBottom: `1px solid ${mix(45)}`,
          },
        },
      },
      MuiTableRow: { styleOverrides: { root: { transition: 'background .2s ease', '&:hover': { background: mix(6) } } } },
      MuiToggleButton: {
        styleOverrides: {
          root: {
            borderRadius: 0, fontWeight: 700, borderColor: mix(30), color: 'rgba(240,240,255,0.75)',
            '&.Mui-selected': { color: '#fff', background: mix(26), boxShadow: `inset 0 -2px 0 ${c}, 0 0 18px ${mix(30)}` },
            '&.Mui-selected:hover': { background: mix(34) },
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 2, background: 'rgba(3, 5, 16, 0.55)',
            '& .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(140, 180, 255, 0.22)' },
            '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: mix(60) },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: c, boxShadow: `0 0 0 3px ${mix(18)}` },
          },
        },
      },
      MuiAlert: { styleOverrides: { root: { borderRadius: 0, clipPath: BEVEL_SM, backdropFilter: 'blur(6px)' } } },
      MuiDialog: { styleOverrides: { paper: { border: `1px solid ${mix(55)}`, boxShadow: `0 0 60px ${mix(25)}, 0 30px 80px rgba(0,0,0,.7)` } } },
      MuiTypography: {
        styleOverrides: {
          h5: { fontFamily: rtl ? undefined : DISPLAY, fontWeight: 800 },
          h6: { fontFamily: rtl ? undefined : DISPLAY, fontWeight: 700, letterSpacing: rtl ? 0 : '0.03em' },
          subtitle2: { color: a, fontWeight: 700 },
        },
      },
    },
  });
}
