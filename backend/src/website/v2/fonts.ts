import fs from 'fs';
import path from 'path';
import type { FontId, WebsiteTheme } from './themes';
import { themeFor } from './themes';
import type { SitePlan } from './types';

/**
 * Self-hosted web fonts for generated sites.
 *
 * The fonts are the Fontsource "variable" packages installed in
 * backend/website-template (pinned in its package-lock). All are SIL Open
 * Font License 1.1; Fontsource's packaging is MIT. Only the subsets a site
 * needs (latin, plus arabic for Persian) are copied into dist/assets/fonts,
 * together with each font's licence, and loaded from a builder-written
 * fonts.css. Nothing is fetched from Google or any CDN at view time, so the
 * strict preview CSP (font-src 'self') holds and the export stays static.
 */

export interface FontFamily {
  id: FontId;
  /** CSS family name declared in fonts.css. */
  family: string;
  /** npm package inside the template's node_modules. */
  pkg: string;
  /** Subset files: [file name inside the package's files/, unicode-range]. */
  subsets: Array<{ subset: 'latin' | 'arabic'; file: string }>;
  fallback: string;
  licence: 'OFL-1.1';
  homepage: string;
}

const LATIN_RANGE = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const ARABIC_RANGE = 'U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC';

const SANS = "'Segoe UI', system-ui, -apple-system, Roboto, 'Helvetica Neue', Arial, sans-serif";
const SERIF = "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif";

export const FONT_FAMILIES: Record<FontId, FontFamily> = {
  inter: { id: 'inter', family: 'Inter Variable', pkg: '@fontsource-variable/inter', subsets: [{ subset: 'latin', file: 'inter-latin-wght-normal.woff2' }], fallback: SANS, licence: 'OFL-1.1', homepage: 'https://github.com/rsms/inter' },
  manrope: { id: 'manrope', family: 'Manrope Variable', pkg: '@fontsource-variable/manrope', subsets: [{ subset: 'latin', file: 'manrope-latin-wght-normal.woff2' }], fallback: SANS, licence: 'OFL-1.1', homepage: 'https://github.com/sharanda/manrope' },
  'space-grotesk': { id: 'space-grotesk', family: 'Space Grotesk Variable', pkg: '@fontsource-variable/space-grotesk', subsets: [{ subset: 'latin', file: 'space-grotesk-latin-wght-normal.woff2' }], fallback: SANS, licence: 'OFL-1.1', homepage: 'https://github.com/floriankarsten/space-grotesk' },
  fraunces: { id: 'fraunces', family: 'Fraunces Variable', pkg: '@fontsource-variable/fraunces', subsets: [{ subset: 'latin', file: 'fraunces-latin-wght-normal.woff2' }], fallback: SERIF, licence: 'OFL-1.1', homepage: 'https://github.com/undercasetype/Fraunces' },
  'playfair-display': { id: 'playfair-display', family: 'Playfair Display Variable', pkg: '@fontsource-variable/playfair-display', subsets: [{ subset: 'latin', file: 'playfair-display-latin-wght-normal.woff2' }], fallback: SERIF, licence: 'OFL-1.1', homepage: 'https://github.com/clauseggers/Playfair-Display' },
  nunito: { id: 'nunito', family: 'Nunito Variable', pkg: '@fontsource-variable/nunito', subsets: [{ subset: 'latin', file: 'nunito-latin-wght-normal.woff2' }], fallback: "ui-rounded, 'SF Pro Rounded', " + SANS, licence: 'OFL-1.1', homepage: 'https://github.com/googlefonts/nunito' },
  'jetbrains-mono': { id: 'jetbrains-mono', family: 'JetBrains Mono Variable', pkg: '@fontsource-variable/jetbrains-mono', subsets: [{ subset: 'latin', file: 'jetbrains-mono-latin-wght-normal.woff2' }], fallback: "'SFMono-Regular', Menlo, Consolas, 'Liberation Mono', monospace", licence: 'OFL-1.1', homepage: 'https://github.com/JetBrains/JetBrainsMono' },
  vazirmatn: { id: 'vazirmatn', family: 'Vazirmatn Variable', pkg: '@fontsource-variable/vazirmatn', subsets: [{ subset: 'arabic', file: 'vazirmatn-arabic-wght-normal.woff2' }, { subset: 'latin', file: 'vazirmatn-latin-wght-normal.woff2' }], fallback: "'Vazirmatn', 'Sahel', 'Segoe UI', Tahoma, 'Noto Sans Arabic', system-ui, sans-serif", licence: 'OFL-1.1', homepage: 'https://github.com/rastikerdar/vazirmatn' },
};

const STYLE_FONT: Record<SitePlan['fontStyle'], FontId> = {
  sans: 'inter', serif: 'fraunces', rounded: 'nunito', mono: 'jetbrains-mono',
};

export interface SiteFonts { heading: FontFamily; body: FontFamily }

type FontPlan = Pick<SitePlan, 'language' | 'fontStyle'> & { theme?: string };

/**
 * Pick heading and body faces. Persian sites always use Vazirmatn. A theme
 * fixes both faces unless the user chose a font style different from the
 * theme's own, which then sets both.
 */
export function fontsForPlan(plan: FontPlan): SiteFonts {
  if (plan.language === 'fa') return { heading: FONT_FAMILIES.vazirmatn, body: FONT_FAMILIES.vazirmatn };
  const theme: WebsiteTheme | undefined = themeFor(plan.theme);
  if (theme && theme.fontStyle === plan.fontStyle) {
    const heading = theme.headingFont === 'vazirmatn' ? 'manrope' : theme.headingFont;
    const body = theme.bodyFont === 'vazirmatn' ? 'manrope' : theme.bodyFont;
    return { heading: FONT_FAMILIES[heading], body: FONT_FAMILIES[body] };
  }
  const face = FONT_FAMILIES[STYLE_FONT[plan.fontStyle] || 'inter'];
  return { heading: face, body: face };
}

export function fontStackFor(face: FontFamily): string {
  return `'${face.family}', ${face.fallback}`;
}

function uniqueFaces(fonts: SiteFonts): FontFamily[] {
  return fonts.heading.id === fonts.body.id ? [fonts.heading] : [fonts.heading, fonts.body];
}

/** fonts.css served from dist/assets/fonts/ (relative URLs, same origin). */
export function renderFontsCss(fonts: SiteFonts): string {
  const blocks: string[] = ['/* Self-hosted fonts (SIL Open Font License 1.1). Licences: ./LICENSES.txt */'];
  for (const face of uniqueFaces(fonts)) {
    for (const subset of face.subsets) {
      blocks.push([
        '@font-face{',
        `font-family:'${face.family}';font-style:normal;font-display:swap;font-weight:100 900;`,
        `src:url(./${subset.file}) format('woff2-variations'),url(./${subset.file}) format('woff2');`,
        `unicode-range:${subset.subset === 'arabic' ? ARABIC_RANGE : LATIN_RANGE};`,
        '}',
      ].join(''));
    }
  }
  return blocks.join('\n') + '\n';
}

export interface CopiedFonts { files: string[]; bytes: number; missing: string[] }

/**
 * Copy the needed woff2 subsets, fonts.css and a LICENSES.txt into
 * `<distDir>/assets/fonts`. Missing packages are reported (the site then
 * falls back to the system font stack), never fatal.
 */
export function copyFonts(templateDir: string, distDir: string, fonts: SiteFonts): CopiedFonts {
  const target = path.join(distDir, 'assets', 'fonts');
  fs.mkdirSync(target, { recursive: true });
  const files: string[] = [];
  const missing: string[] = [];
  let bytes = 0;
  const licences: string[] = [
    'Fonts bundled with this website. Each is licensed under the SIL Open Font License 1.1 (https://openfontlicense.org).',
    'Packaged by Fontsource (https://fontsource.org, MIT). Full licence texts follow.',
    '',
  ];
  for (const face of uniqueFaces(fonts)) {
    const pkgDir = path.join(templateDir, 'node_modules', ...face.pkg.split('/'));
    for (const subset of face.subsets) {
      const source = path.join(pkgDir, 'files', subset.file);
      if (!fs.existsSync(source)) { missing.push(subset.file); continue; }
      fs.copyFileSync(source, path.join(target, subset.file));
      files.push(subset.file);
      bytes += fs.statSync(source).size;
    }
    const licencePath = path.join(pkgDir, 'LICENSE');
    licences.push(`==== ${face.family} (${face.homepage}) ====`);
    licences.push(fs.existsSync(licencePath) ? fs.readFileSync(licencePath, 'utf8').trim() : 'SIL Open Font License 1.1');
    licences.push('');
  }
  const css = renderFontsCss(fonts);
  fs.writeFileSync(path.join(target, 'fonts.css'), css, 'utf8');
  fs.writeFileSync(path.join(target, 'LICENSES.txt'), licences.join('\n'), 'utf8');
  bytes += Buffer.byteLength(css);
  return { files, bytes, missing };
}
