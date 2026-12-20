import fs from 'fs';
import os from 'os';
import path from 'path';
import { contrastRatio, ensureContrast, resolveColors } from '../src/website/v2/color';
import { renderDesignSystemCss, renderIconTsx, renderLayoutTsx, renderMapEmbedTsx, renderShellFiles } from '../src/website/v2/design';
import { FONT_FAMILIES, fontsForPlan, renderFontsCss } from '../src/website/v2/fonts';
import { LUCIDE_ICONS } from '../src/website/v2/icons';
import { CSS_VOCABULARY, pagePrompt } from '../src/website/v2/prompts';
import { staticCheck } from '../src/website/v2/pathSafety';
import { SECTION_KINDS, SECTION_TEMPLATES, WEBSITE_THEMES } from '../src/website/v2/themes';
import { previewCspFor } from '../src/website/v2/artifacts';
import { renderSiteConfig, WebsiteV2Service } from '../src/website/v2/WebsiteV2Service';
import { SandboxBuilder, isTemplateInstalled } from '../src/website/v2/SandboxBuilder';
import { sitePlanSchema, websiteV2InputSchema } from '../src/website/v2/types';
import { validPlan } from './helpers/websiteV2Fixtures';

// Showcase fixtures shared with the Chromium E2E (tools/website-showcase).
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createShowcaseGenerate, planFor } = require('../../tools/website-showcase/showcase.js');

const describeBuild = isTemplateInstalled() ? describe : describe.skip;
const noopReport = async () => undefined;
const NEW_THEMES = ['glass', 'editorial', 'startup', 'luxury', 'persian-minimal', 'pastel', 'noir'];

function planWithTheme(id: string, language: 'en' | 'fa' = 'en') {
  const theme = WEBSITE_THEMES[id];
  return { ...sitePlanSchema.parse(validPlan), language, palette: { ...theme.palette }, fontStyle: theme.fontStyle, theme: id };
}

/** Pull "--name:value" pairs out of one CSS rule block. */
function cssVars(css: string, selector: string): Record<string, string> {
  const start = css.indexOf(selector + '{');
  expect(start).toBeGreaterThanOrEqual(0);
  const body = css.slice(start + selector.length + 1, css.indexOf('}', start));
  const vars: Record<string, string> = {};
  for (const match of body.matchAll(/(--[a-z0-9-]+):([^;]+);/g)) vars[match[1]] = match[2].trim();
  return vars;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
}

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

describe('Website design pro — themes', () => {
  it('ships at least 6 new themes, each with an alternate colour mode', () => {
    expect(Object.keys(WEBSITE_THEMES)).toEqual(expect.arrayContaining(NEW_THEMES));
    expect(Object.keys(WEBSITE_THEMES).length).toBeGreaterThanOrEqual(13);
    for (const theme of Object.values(WEBSITE_THEMES)) {
      for (const palette of [theme.palette, theme.alt]) {
        for (const value of Object.values(palette)) expect(value).toMatch(/^#[0-9a-f]{6}$/i);
      }
      expect(resolveColors(theme.palette).dark).not.toBe(resolveColors(theme.alt).dark);
      expect(FONT_FAMILIES[theme.headingFont]).toBeTruthy();
      expect(FONT_FAMILIES[theme.bodyFont]).toBeTruthy();
    }
  });

  it('meets WCAG AA text contrast in every theme and both modes (computed colours)', () => {
    const failures: string[] = [];
    for (const theme of Object.values(WEBSITE_THEMES)) {
      for (const [mode, palette] of [['base', theme.palette], ['alt', theme.alt]] as const) {
        const c = resolveColors(palette);
        const checks: Array<[string, string, string, number]> = [
          ['text/bg', c.text, c.background, 7], ['text/surface', c.text, c.surface, 7],
          ['muted/bg', c.muted, c.background, 4.5], ['muted/surface', c.muted, c.surface, 4.5],
          ['primaryInk/bg', c.primaryInk, c.background, 4.5], ['primaryInk/surface', c.primaryInk, c.surface, 4.5],
          ['accentInk/bg', c.accentInk, c.background, 4.5], ['onButton/button', c.onButton, c.buttonBg, 4.5],
        ];
        for (const [name, fg, bg, min] of checks) {
          const ratio = contrastRatio(fg, bg);
          if (ratio < min) failures.push(`${theme.id}/${mode} ${name} ${ratio.toFixed(2)} < ${min}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it('meets WCAG AA in the generated CSS custom properties too (automated CSS check)', () => {
    for (const id of Object.keys(WEBSITE_THEMES)) {
      const css = renderDesignSystemCss(planWithTheme(id));
      for (const block of [':root', ':root[data-mode="alt"]']) {
        const v = cssVars(css, block);
        expect(contrastRatio(v['--color-text'], v['--color-bg'])).toBeGreaterThanOrEqual(7);
        expect(contrastRatio(v['--color-muted'], v['--color-surface'])).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(v['--color-primary-ink'], v['--color-bg'])).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(v['--color-on-primary'], v['--color-button'])).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('repairs contrast for arbitrary model-invented palettes (200 seeded random palettes)', () => {
    const random = seeded(42);
    const hex = () => '#' + Math.floor(random() * 0xffffff).toString(16).padStart(6, '0');
    for (let i = 0; i < 200; i += 1) {
      const c = resolveColors({ primary: hex(), accent: hex(), background: hex(), surface: hex(), text: hex() });
      expect(contrastRatio(c.text, c.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c.muted, c.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c.primaryInk, c.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c.onButton, c.buttonBg)).toBeGreaterThanOrEqual(4.5);
    }
    expect(ensureContrast('#777777', '#808080', 4.5)).not.toBe('#777777');
  });

  it('matches the per-theme design token snapshot', () => {
    const summary = Object.fromEntries(Object.values(WEBSITE_THEMES).map((theme) => {
      const plan = planWithTheme(theme.id);
      const fonts = fontsForPlan(plan);
      const base = resolveColors(theme.palette);
      return [theme.id, {
        fonts: [fonts.heading.family, fonts.body.family],
        radius: theme.radius, scale: theme.scale, card: theme.cardStyle, hero: theme.heroVariant, caps: theme.caps,
        ink: [base.primaryInk, base.muted, base.buttonBg, base.onButton],
      }];
    }));
    expect(summary).toMatchSnapshot();
  });
});

describe('Website design pro — CSS structure per theme', () => {
  it.each(Object.keys(WEBSITE_THEMES))('theme %s: full class vocabulary, RTL-safe, no remote URLs', (id) => {
    for (const language of ['en', 'fa'] as const) {
      const plan = planWithTheme(id, language);
      const css = renderDesignSystemCss(plan);
      for (const name of CSS_VOCABULARY) expect(css).toMatch(new RegExp(`\\.${escapeRegExp(name)}(?![a-z0-9-])`));
      expect(css).not.toMatch(/margin-left|margin-right|padding-left|padding-right|text-align:left|text-align:right|\bleft:|\bright:/);
      expect(css).not.toMatch(/url\(/);
      expect(css).toContain('@media (prefers-reduced-motion:reduce)');
      expect(css).toContain('@media (prefers-reduced-motion:no-preference)');
      expect(css).toContain('animation-timeline:view()');
      expect(css).toContain(':root[data-mode="alt"]');
      expect(css).toContain('--step-6');
      expect(css).toContain('--space-3xl');
      if (WEBSITE_THEMES[id].cardStyle === 'glass') expect(css).toContain('backdrop-filter:blur(18px)');
      expect(staticCheck(renderShellFiles(plan))).toEqual([]);
    }
  });

  it('uses Vazirmatn and RTL-aware details for Persian', () => {
    const plan = planWithTheme('startup', 'fa');
    expect(fontsForPlan(plan).heading.id).toBe('vazirmatn');
    const css = renderDesignSystemCss(plan);
    expect(css).toContain('Vazirmatn Variable');
    expect(css).toContain('[dir="rtl"] .icon[data-icon^="arrow-"]{transform:scaleX(-1)}');
    expect(css).toMatch(/line-height:1\.85/);
    expect(renderFontsCss(fontsForPlan(plan))).toMatch(/U\+0600-06FF/);
    expect(renderLayoutTsx()).toContain('dir={site.dir}');
    expect(renderLayoutTsx()).toContain('رفتن به محتوا');
  });

  it('picks theme faces for Latin sites and the user font style when it differs', () => {
    expect(fontsForPlan({ language: 'en', fontStyle: 'serif', theme: 'luxury' }).heading.id).toBe('playfair-display');
    expect(fontsForPlan({ language: 'en', fontStyle: 'mono', theme: 'luxury' }).body.id).toBe('jetbrains-mono');
    expect(fontsForPlan({ language: 'en', fontStyle: 'sans', theme: 'persian-minimal' }).body.id).toBe('manrope');
  });
});

describe('Website design pro — section recipes', () => {
  it.each(SECTION_KINDS)('section %s: recipe uses only classes the design system defines', (kind) => {
    const recipe = SECTION_TEMPLATES[kind];
    expect(recipe).toBeTruthy();
    const css = renderDesignSystemCss(planWithTheme('nebula'));
    const classes = Array.from(recipe.matchAll(/(?<!(?:kind|name)=)"([a-z][a-z0-9 -]*)"/g))
      .flatMap((m) => m[1].split(' ')).filter((token) => /^[a-z][a-z0-9-]*$/.test(token));
    if (kind !== 'map') expect(classes.length).toBeGreaterThan(0);
    const missing = classes.filter((name) => !new RegExp(`\\.${escapeRegExp(name)}(?![a-z0-9-])`).test(css));
    expect(missing).toEqual([]);
  });

  it('covers the modern section set and theme hero variants in page prompts', () => {
    for (const kind of ['hero', 'hero-centered', 'hero-image', 'bento', 'pricing', 'testimonials', 'faq', 'gallery', 'team', 'stats', 'cta', 'blog', 'contact', 'map', 'logos']) {
      expect(SECTION_KINDS).toContain(kind);
    }
    const plan = { ...planWithTheme('luxury'), pages: [{ id: 'home', title: 'Home', path: '/', purpose: '', sections: [{ id: 'hero', kind: 'hero', heading: 'Hi', summary: '', components: [] }] }] };
    const { prompt } = pagePrompt(plan as any, plan.pages[0] as any, 'A jeweller');
    expect(prompt).toContain('hero-image');
    expect(prompt).toContain('../components/Icon');
    expect(prompt).toContain('../components/MapEmbed');
  });
});

describe('Website design pro — icons and map', () => {
  it('bundles a Lucide subset with its ISC licence', () => {
    expect(Object.keys(LUCIDE_ICONS).length).toBeGreaterThanOrEqual(45);
    for (const name of ['rocket', 'star', 'map-pin', 'sun', 'moon', 'menu', 'x', 'arrow-right']) expect(LUCIDE_ICONS[name]).toBeTruthy();
    expect(fs.readFileSync(path.join(__dirname, '../src/website/v2/licenses/LUCIDE-LICENSE.txt'), 'utf8')).toContain('ISC License');
    expect(renderIconTsx()).toContain('Lucide');
  });

  it('embeds OpenStreetMap only with user coordinates and always shows attribution', () => {
    const map = renderMapEmbedTsx();
    expect(map).toContain('/export/embed.html?bbox=');
    expect(map).toContain('OpenStreetMap');
    expect(map).toContain("'/copyright'");
    expect(map).not.toMatch(/nominatim/i);
    expect(previewCspFor('http://x')).toContain('frame-src https://www.openstreetmap.org');
    const parsed = websiteV2InputSchema.parse({ prompt: 'A cafe in Shiraz please', brief: { location: { label: 'Zand St', lat: 29.61, lon: 52.54 } } });
    expect(parsed.brief?.location?.lat).toBe(29.61);
    expect(websiteV2InputSchema.safeParse({ prompt: 'A cafe in Shiraz please', brief: { location: { label: 'x', lat: 29 } } }).success).toBe(false);
    const config = renderSiteConfig({ ...sitePlanSchema.parse(validPlan), location: { label: 'Zand St', lat: 29.61, lon: 52.54 } });
    expect(config).toContain('"lat": 29.61');
    expect(config).toContain('baseDark');
  });
});

describeBuild('Website design pro — real builds (sandbox, showcase mock provider)', () => {
  jest.setTimeout(180000);

  it.each([['en', 'startup'], ['fa', 'persian-minimal']] as const)('builds the %s showcase with self-hosted fonts', async (lang, theme) => {
    const { generate } = createShowcaseGenerate(lang, { heroVariant: 'split' });
    const service = new WebsiteV2Service(generate, new SandboxBuilder(), { providerRetryDelayMs: 0, maxRepairs: 0 });
    const outDir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wb-pro-')), 'dist');
    const result = await service.create(lang === 'fa' ? 'یک وب‌سایت برای کافه نور در شیراز' : 'A website for Lumen Roasters', lang, outDir, noopReport, { theme, location: { label: 'Zand St', lat: 29.61, lon: 52.54 } });
    expect(result.build.ok).toBe(true);
    expect(result.repairs).toEqual([]);
    expect(result.plan.siteName).toBe(planFor(lang).siteName);
    const html = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
    expect(html).toContain('./assets/fonts/fonts.css');
    expect(html).toContain(`dir="${lang === 'fa' ? 'rtl' : 'ltr'}"`);
    const fontDir = path.join(outDir, 'assets', 'fonts');
    const woff = fs.readdirSync(fontDir).filter((file) => file.endsWith('.woff2'));
    expect(woff.length).toBeGreaterThan(0);
    if (lang === 'fa') expect(woff).toContain('vazirmatn-arabic-wght-normal.woff2');
    expect(fs.readFileSync(path.join(fontDir, 'LICENSES.txt'), 'utf8')).toContain('SIL Open Font License');
    expect(result.files['src/components/Icon.tsx']).toBeTruthy();
    expect(result.files['src/components/MapEmbed.tsx']).toBeTruthy();
    expect(result.files['src/siteConfig.ts']).toContain('52.54');
  });
});
