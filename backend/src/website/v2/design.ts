import type { SitePlan } from './types';
import { themeFor, type CardStyle, type WebsiteTheme } from './themes';
import { resolveColors, type ResolvedColors } from './color';
import { fontStackFor, fontsForPlan } from './fonts';
import { LUCIDE_ICONS } from './icons';

/**
 * Deterministic site shell: the design system (styles.css), the Layout, and
 * the Placeholder, Icon and MapEmbed components. Writing these in code
 * instead of asking the model gives every site a polished, consistent base,
 * works in RTL by construction (CSS logical properties only), and saves slow
 * LLM calls on free tiers. Pages are still written by the model on top of
 * this vocabulary.
 *
 * Quality bar (studied, not copied, from Framer/Relume/v0-style output):
 * fluid modular type scale, fluid spacing tokens, 12-column-friendly grids
 * and a bento grid, hero variants, glass/outline/elevated card styles,
 * CSS-only entrance and scroll-driven reveal animations that switch off
 * under prefers-reduced-motion, a light/dark mode toggle, and WCAG AA text
 * contrast enforced by color.ts for every palette.
 */

type CssPlan = Pick<SitePlan, 'palette' | 'fontStyle' | 'language'> & { theme?: string };

/** Kept for callers/tests: the body font stack for a plan. */
export function fontStack(plan: Pick<SitePlan, 'fontStyle' | 'language'> & { theme?: string }): string {
  return fontStackFor(fontsForPlan(plan).body);
}

/** Fallback alternate palette for model-invented palettes (no theme): flip light/dark around the brand colours. */
export function derivedAltPalette(palette: SitePlan['palette']): SitePlan['palette'] {
  const dark = resolveColors(palette).dark;
  return dark
    ? { primary: palette.primary, accent: palette.accent, background: '#f8f7f4', surface: '#ffffff', text: '#14161c' }
    : { primary: palette.primary, accent: palette.accent, background: '#0c0e14', surface: '#161a24', text: '#f1f3f8' };
}

function colorVars(c: ResolvedColors): string {
  const line = c.dark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)';
  const shadow = c.dark ? '0 1px 0 rgba(255,255,255,0.04) inset, 0 24px 60px -20px rgba(0,0,0,0.65)' : '0 1px 2px rgba(15,23,42,0.06), 0 22px 48px -22px rgba(15,23,42,0.22)';
  return [
    `--color-primary:${c.primary};--color-accent:${c.accent};--color-bg:${c.background};--color-surface:${c.surface};--color-text:${c.text};`,
    `--color-primary-ink:${c.primaryInk};--color-accent-ink:${c.accentInk};--color-muted:${c.muted};`,
    `--color-button:${c.buttonBg};--color-on-primary:${c.onButton};--color-line:${line};--shadow:${shadow};`,
    `--glow-a:color-mix(in srgb, var(--color-primary) ${c.dark ? 20 : 12}%, transparent);--glow-b:color-mix(in srgb, var(--color-accent) ${c.dark ? 16 : 9}%, transparent);`,
    `color-scheme:${c.dark ? 'dark' : 'light'};`,
  ].join('');
}

/** Fluid clamp() between 360px and 1280px viewports. */
function fluid(minRem: number, maxRem: number): string {
  const slope = (maxRem - minRem) / ((1280 - 360) / 16);
  const intercept = minRem - slope * (360 / 16);
  return `clamp(${minRem.toFixed(3)}rem, ${intercept.toFixed(3)}rem + ${(slope * 100).toFixed(3)}vw, ${maxRem.toFixed(3)}rem)`;
}

/** Modular type scale: steps -2..6 from a 1.0625rem body, ratio 1.2 on mobile and the theme's ratio on desktop. */
export function typeScale(ratio: number): Record<string, string> {
  const steps: Record<string, string> = {};
  for (let step = -2; step <= 6; step += 1) {
    const min = 1.0 * 1.2 ** step;
    const max = 1.0625 * ratio ** step;
    steps[`--step-${step < 0 ? 'n' + -step : step}`] = fluid(Math.min(min, max), Math.max(min, max));
  }
  return steps;
}

const SPACE: Array<[string, number, number]> = [
  ['3xs', 0.25, 0.3125], ['2xs', 0.5, 0.5625], ['xs', 0.75, 0.875], ['s', 1, 1.125], ['m', 1.5, 1.75],
  ['l', 2, 2.25], ['xl', 3, 3.375], ['2xl', 4, 4.5], ['3xl', 5, 7],
];

function cardRules(style: CardStyle): string[] {
  if (style === 'glass') {
    return [
      '.card,.testimonial,.faq-item,.step,.form,.cta{background:color-mix(in srgb, var(--color-surface) 62%, transparent);backdrop-filter:blur(18px) saturate(140%);-webkit-backdrop-filter:blur(18px) saturate(140%);border:1px solid color-mix(in srgb, var(--color-text) 14%, transparent)}',
    ];
  }
  if (style === 'outline') return ['.card,.testimonial,.step{box-shadow:none}', '.card:hover{box-shadow:var(--shadow)}'];
  if (style === 'flat') return ['.card,.testimonial,.step{box-shadow:none;border-color:transparent}', '.card:hover{border-color:var(--color-line)}'];
  return [];
}

export function renderDesignSystemCss(plan: CssPlan): string {
  const theme: WebsiteTheme | undefined = themeFor(plan.theme);
  const base = resolveColors(plan.palette);
  const alt = resolveColors(theme && plan.palette.background === theme.palette.background ? theme.alt : derivedAltPalette(plan.palette));
  const radius = theme?.radius ?? 16;
  const fonts = fontsForPlan(plan);
  const rtl = plan.language === 'fa';
  const caps = Boolean(theme?.caps) && !rtl;
  const scale = typeScale(theme?.scale ?? 1.28);
  const tokens = Object.entries(scale).map(([name, value]) => `${name}:${value};`).join('')
    + SPACE.map(([name, min, max]) => `--space-${name}:${fluid(min, max)};`).join('');
  const lineHeight = rtl ? 1.85 : 1.65;
  return [
    '/* Design system generated by SINA AI STUDIO Website Builder. Logical properties keep it RTL-safe; colours are WCAG AA by construction. */',
    ':root{',
    colorVars(base),
    `--radius:${radius}px;--radius-sm:${Math.max(4, Math.round(radius / 2))}px;--radius-lg:${Math.round(radius * 1.5)}px;--max:1200px;--measure:68ch;`,
    `--font:${fontStackFor(fonts.body)};--font-display:${fontStackFor(fonts.heading)};`,
    tokens,
    '--ease-out:cubic-bezier(.16,1,.3,1);',
    '}',
    `:root[data-mode="alt"]{${colorVars(alt)}}`,
    '*,*::before,*::after{box-sizing:border-box}',
    'html{scroll-behavior:smooth;-webkit-text-size-adjust:100%;text-rendering:optimizeLegibility;-webkit-font-smoothing:antialiased}',
    `body{margin:0;font-family:var(--font);font-size:var(--step-0);line-height:${lineHeight};color:var(--color-text);background:var(--color-bg);`
      + 'background-image:radial-gradient(1200px 640px at 88% -12%, var(--glow-a), transparent 62%),radial-gradient(900px 540px at -12% 18%, var(--glow-b), transparent 60%);background-attachment:fixed;transition:background-color .3s ease,color .3s ease}',
    'img,svg,iframe{display:block;max-width:100%}',
    'a{color:var(--color-primary-ink);text-decoration:none;text-underline-offset:.2em}a:hover{text-decoration:underline}',
    `h1,h2,h3,h4{font-family:var(--font-display);line-height:${rtl ? 1.45 : 1.12};margin:0 0 .5em;letter-spacing:${rtl ? '0' : '-0.02em'};font-weight:${rtl ? 800 : 700};text-wrap:balance}`,
    'h1{font-size:var(--step-5)}h2{font-size:var(--step-3)}h3{font-size:var(--step-1)}h4{font-size:var(--step-0)}',
    'p{margin:0 0 1em;text-wrap:pretty}ul,ol{padding-inline-start:1.2em}',
    'small{font-size:var(--step-n1)}',
    ':focus-visible{outline:3px solid var(--color-accent-ink);outline-offset:3px;border-radius:6px}',
    '.skip-link{position:absolute;inset-inline-start:1rem;inset-block-start:-4rem;z-index:50;padding:.6rem 1rem;border-radius:var(--radius-sm);background:var(--color-button);color:var(--color-on-primary);font-weight:700}',
    '.skip-link:focus{inset-block-start:1rem}',
    '.container{width:min(100% - 2.5rem, var(--max));margin-inline:auto}',
    // Header / nav / footer
    '.site-header{position:sticky;top:0;z-index:20;backdrop-filter:blur(16px) saturate(150%);-webkit-backdrop-filter:blur(16px) saturate(150%);background:color-mix(in srgb, var(--color-bg) 76%, transparent);border-block-end:1px solid var(--color-line)}',
    '.site-header .container{display:flex;align-items:center;justify-content:space-between;gap:1rem;min-height:70px;position:relative}',
    '.brand{font-family:var(--font-display);font-weight:800;font-size:var(--step-1);color:var(--color-text);display:inline-flex;align-items:center;gap:.6rem;letter-spacing:-0.01em}',
    '.brand-mark{inline-size:28px;block-size:28px;border-radius:calc(var(--radius-sm) + 2px);display:inline-grid;place-items:center;color:var(--color-on-primary);background:linear-gradient(135deg,var(--color-button),color-mix(in srgb, var(--color-button) 55%, var(--color-accent)));font-size:.95rem;box-shadow:0 6px 20px -6px var(--color-primary)}',
    '.brand:hover{text-decoration:none}',
    '.header-actions{display:flex;align-items:center;gap:.4rem}',
    '.site-nav{display:flex;gap:.2rem;align-items:center}',
    '.site-nav a{color:var(--color-text);opacity:.85;padding:.5rem .85rem;border-radius:999px;font-weight:600;font-size:var(--step-n1)}',
    '.site-nav a:hover{opacity:1;text-decoration:none;background:color-mix(in srgb, var(--color-text) 8%, transparent)}',
    '.site-nav a.active{opacity:1;color:var(--color-on-primary);background:var(--color-button)}',
    '.icon-btn,.nav-toggle{display:inline-flex;align-items:center;justify-content:center;gap:.35rem;min-inline-size:42px;min-block-size:42px;background:transparent;color:var(--color-text);border:1px solid var(--color-line);border-radius:999px;padding:.4rem .7rem;font:inherit;font-size:var(--step-n1);cursor:pointer}',
    '.icon-btn:hover,.nav-toggle:hover{border-color:var(--color-primary-ink);color:var(--color-primary-ink)}',
    '.nav-toggle{display:none}',
    '.site-footer{margin-block-start:var(--space-2xl);padding-block:var(--space-xl) var(--space-l);border-block-start:1px solid var(--color-line);color:var(--color-muted);font-size:var(--step-n1)}',
    '.footer-grid{display:grid;gap:var(--space-l)}',
    '.footer-grid h4{color:var(--color-text);font-size:var(--step-0);margin-block-end:.6em}',
    '.footer-links{list-style:none;padding:0;margin:0;display:grid;gap:.35rem}',
    '.footer-links a{color:var(--color-muted)}.footer-links a:hover{color:var(--color-primary-ink)}',
    '.footer-bottom{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.75rem;margin-block-start:var(--space-l);padding-block-start:var(--space-s);border-block-start:1px solid var(--color-line)}',
    // Sections and typography helpers
    '.section{padding-block:var(--space-2xl)}',
    '.section-title + .grid,.section-title + .faq,.section-title + .gallery,.section-title + .bento,.section-title + .split,.section-title + .steps{margin-block-start:var(--space-l)}',
    '.section > *{width:min(100% - 2.5rem, var(--max));margin-inline:auto}',
    '.section-title{text-align:center;margin-block-end:.35em;font-size:var(--step-3)}',
    '.section-lead{text-align:center;color:var(--color-muted);max-width:640px;margin:0 auto var(--space-xl);font-size:var(--step-1);line-height:1.55}',
    `.eyebrow,.badge{display:inline-flex;align-items:center;gap:.4rem;padding:.3rem .8rem;border-radius:999px;font-size:var(--step-n1);font-weight:700;${caps ? 'text-transform:uppercase;letter-spacing:.12em;' : 'letter-spacing:.02em;'}`
      + 'color:var(--color-primary-ink);background:color-mix(in srgb, var(--color-primary) 13%, transparent);border:1px solid color-mix(in srgb, var(--color-primary) 32%, transparent)}',
    '.muted{color:var(--color-muted)}',
    '.prose{max-width:var(--measure)}.prose p{font-size:var(--step-0)}',
    '.stack{display:flex;flex-direction:column;gap:var(--space-s)}',
    '.split{display:grid;gap:var(--space-xl);align-items:center}',
    // Hero variants
    '.hero{padding-block:var(--space-3xl) var(--space-xl);position:relative}',
    '.hero-title{font-size:min(var(--step-6), 5.25rem);margin-block:.5rem .35em;background:linear-gradient(120deg,var(--color-text) 35%,var(--color-primary-ink));-webkit-background-clip:text;background-clip:text;color:transparent}',
    '.hero-subtitle{font-size:var(--step-1);color:var(--color-muted);max-width:36ch;line-height:1.55}',
    '.hero-actions{display:flex;flex-wrap:wrap;gap:.8rem;margin-block-start:var(--space-m)}',
    '.hero-proof{display:flex;align-items:center;gap:.5rem;margin-block-start:var(--space-m);color:var(--color-muted);font-size:var(--step-n1)}',
    '.hero-split .hero-title{font-size:min(var(--step-5), 4.25rem)}',
    '.hero-centered .hero-copy{text-align:center;max-width:860px;margin-inline:auto}',
    '.hero-centered .hero-subtitle{margin-inline:auto;max-width:48ch}',
    '.hero-centered .hero-actions,.hero-centered .hero-proof{justify-content:center}',
    '.hero-centered .hero-media{margin-block-start:var(--space-xl)}',
    '.hero-centered .hero-media .ph{--ph-ratio:21/9}',
    '.hero-image{display:grid;min-height:min(86vh,820px);align-items:end;padding:0;isolation:isolate;overflow:hidden}',
    '.hero-image > *{width:auto;margin:0}',
    '.hero-image .hero-media{position:absolute;inset:0;z-index:-1}',
    '.hero-image .hero-media .ph{block-size:100%;aspect-ratio:auto;border-radius:0;border:0;box-shadow:none}',
    '.hero-image .ph-label{display:none}',
    '.hero-image .hero-media::after{content:"";position:absolute;inset:0;background:linear-gradient(to top,rgba(0,0,0,.82),rgba(0,0,0,.35) 55%,rgba(0,0,0,.1))}',
    '.hero-image .hero-copy{width:min(100% - 2.5rem, var(--max));margin-inline:auto;padding-block:var(--space-3xl);color:#fff}',
    '.hero-image .hero-title{background:none;color:#fff}',
    '.hero-image .hero-subtitle,.hero-image .hero-proof{color:rgba(255,255,255,.86)}',
    '.hero-image .eyebrow{color:#fff;background:rgba(255,255,255,.14);border-color:rgba(255,255,255,.3)}',
    '.hero-image .btn-outline{color:#fff;border-color:rgba(255,255,255,.55)}',
    // Buttons
    `.btn{display:inline-flex;align-items:center;justify-content:center;gap:.5rem;min-block-size:46px;padding:.75rem 1.4rem;border-radius:${radius <= 4 ? 'var(--radius-sm)' : '999px'};font:inherit;font-size:var(--step-0);font-weight:700;cursor:pointer;border:1px solid transparent;${caps ? 'text-transform:uppercase;letter-spacing:.08em;font-size:var(--step-n1);' : ''}`
      + 'transition:transform .2s var(--ease-out), box-shadow .25s ease, background-color .2s ease, color .2s ease;text-decoration:none}',
    '.btn:hover{transform:translateY(-2px);text-decoration:none}',
    '.btn:active{transform:translateY(0)}',
    '.btn-primary{background:var(--color-button);color:var(--color-on-primary);box-shadow:0 12px 30px -12px var(--color-primary)}',
    '.btn-primary:hover{box-shadow:0 18px 40px -14px var(--color-primary)}',
    '.btn-outline{background:transparent;color:var(--color-text);border-color:color-mix(in srgb, var(--color-text) 24%, transparent)}',
    '.btn-outline:hover{border-color:var(--color-primary-ink);color:var(--color-primary-ink)}',
    '.btn-block{inline-size:100%}',
    // Grids and cards
    '.grid{display:grid;gap:var(--space-m)}',
    '.grid-auto{grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr))}',
    '.card{position:relative;background:var(--color-surface);border:1px solid var(--color-line);border-radius:var(--radius);padding:var(--space-m);box-shadow:var(--shadow);transition:transform .3s var(--ease-out), border-color .25s ease, box-shadow .3s ease}',
    '.card:hover{transform:translateY(-4px);border-color:color-mix(in srgb, var(--color-primary) 45%, transparent)}',
    '.card-title{font-family:var(--font-display);font-size:var(--step-1);font-weight:700;margin-block:.7rem .35rem;line-height:1.3}',
    '.card p{color:var(--color-muted)}',
    '.card .price{color:var(--color-text)}',
    '.feature-icon{display:inline-grid;place-items:center;inline-size:52px;block-size:52px;border-radius:calc(var(--radius-sm) + 4px);color:var(--color-primary-ink);background:color-mix(in srgb, var(--color-primary) 14%, transparent);border:1px solid color-mix(in srgb, var(--color-primary) 26%, transparent)}',
    '.feature-icon svg{inline-size:24px;block-size:24px}',
    '.icon{inline-size:1.15em;block-size:1.15em;flex:none;display:inline-block;vertical-align:-0.18em}',
    '[dir="rtl"] .icon[data-icon^="arrow-"]{transform:scaleX(-1)}',
    '.bento{display:grid;gap:var(--space-s);grid-template-columns:1fr}',
    '.bento-item{display:flex;flex-direction:column;justify-content:flex-start;min-block-size:200px;overflow:hidden}',
    '.bento-item .ph{margin-block-start:auto}',
    '.logos{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:var(--space-s) var(--space-xl);opacity:.85}',
    '.logo-word{font-family:var(--font-display);font-weight:800;font-size:var(--step-2);letter-spacing:-0.02em;color:var(--color-muted)}',
    '.price-card{display:flex;flex-direction:column}',
    '.price-card .btn{margin-block-start:auto}',
    '.price-card.featured{border-color:var(--color-primary);box-shadow:0 0 0 1px var(--color-primary), var(--shadow)}',
    '.price-card .badge{align-self:flex-start}',
    '.price{font-family:var(--font-display);font-size:var(--step-4);font-weight:800;color:var(--color-text);margin-block:.4rem;line-height:1.1}',
    '.price small{font-size:var(--step-n1);color:var(--color-muted);font-weight:500}',
    '.list{list-style:none;padding:0;margin:0 0 1.4rem;display:grid;gap:.55rem}',
    '.list li{padding-inline-start:1.7rem;position:relative}',
    '.list li::before{content:"✓";position:absolute;inset-inline-start:0;color:var(--color-accent-ink);font-weight:800}',
    '.stat{text-align:center;padding:var(--space-s)}',
    '.stat strong{display:block;font-family:var(--font-display);font-size:var(--step-4);color:var(--color-primary-ink);line-height:1.05;letter-spacing:-0.02em}',
    '.stats-band{padding:var(--space-m);border-radius:var(--radius-lg);background:color-mix(in srgb, var(--color-surface) 80%, transparent);border:1px solid var(--color-line)}',
    '.testimonial{margin:0;background:var(--color-surface);border:1px solid var(--color-line);border-radius:var(--radius);padding:var(--space-m);box-shadow:var(--shadow);display:flex;flex-direction:column;gap:.8rem}',
    '.testimonial blockquote{margin:0;font-size:var(--step-0)}',
    '.testimonial figcaption{display:flex;align-items:center;gap:.75rem;color:var(--color-muted);font-size:var(--step-n1);margin-block-start:auto}',
    '.testimonial figcaption .ph-avatar{inline-size:44px;max-inline-size:44px;margin:0}',
    '.stars{display:flex;gap:.15rem;color:var(--color-accent-ink)}',
    '.stars svg{fill:currentColor}',
    '.team-card{text-align:center}',
    '.faq{max-width:820px;margin-inline:auto}',
    '.faq-item{background:var(--color-surface);border:1px solid var(--color-line);border-radius:var(--radius-sm);padding:1rem 1.25rem;margin-block-end:.75rem;max-width:820px;margin-inline:auto}',
    '.faq-item summary{cursor:pointer;font-weight:700;list-style:none;display:flex;justify-content:space-between;gap:1rem}',
    '.faq-item summary::after{content:"+";font-weight:800;color:var(--color-primary-ink);transition:transform .25s ease}',
    '.faq-item[open] summary::after{transform:rotate(45deg)}',
    '.faq-item summary::-webkit-details-marker{display:none}',
    '.faq-item[open] summary{color:var(--color-primary-ink);margin-block-end:.5rem}',
    '.faq-item p{color:var(--color-muted);margin:0}',
    '.steps{list-style:none;padding:0;display:grid;gap:var(--space-s);counter-reset:step}',
    '.step{counter-increment:step;background:var(--color-surface);border:1px solid var(--color-line);border-radius:var(--radius);padding:var(--space-m);position:relative}',
    '.step::before{content:counter(step, decimal-leading-zero);display:block;font-family:var(--font-display);font-size:var(--step-3);font-weight:800;line-height:1;margin-block-end:.6rem;color:var(--color-primary-ink)}',
    '.gallery{display:grid;gap:var(--space-s);grid-template-columns:repeat(2,1fr)}',
    '.gallery-item{margin:0;display:grid;gap:.4rem}',
    '.gallery-item figcaption{font-size:var(--step-n1);color:var(--color-muted)}',
    '.post-card{display:flex;flex-direction:column;gap:.2rem}',
    '.post-card .ph{margin:calc(var(--space-m) * -1) calc(var(--space-m) * -1) .6rem;border-radius:var(--radius) var(--radius) 0 0;border:0;box-shadow:none}',
    '.post-meta{font-size:var(--step-n1);color:var(--color-muted)}',
    '.menu-list{list-style:none;padding:0;margin:0;display:grid;gap:.9rem}',
    '.menu-item{display:flex;align-items:baseline;gap:.6rem;font-weight:700}',
    '.menu-dots{flex:1;border-block-end:2px dotted var(--color-line);transform:translateY(-.3em)}',
    '.contact-list{list-style:none;padding:0;margin:0 0 var(--space-m);display:grid;gap:.75rem}',
    '.contact-list li{display:flex;gap:.65rem;align-items:flex-start}',
    '.contact-list .icon{color:var(--color-primary-ink);margin-block-start:.25em}',
    '.cta{text-align:center;padding:var(--space-2xl) var(--space-l);border-radius:var(--radius-lg);position:relative;overflow:hidden;'
      + 'background:radial-gradient(600px 300px at 15% 0%, color-mix(in srgb, var(--color-primary) 30%, transparent), transparent 70%),radial-gradient(600px 300px at 85% 100%, color-mix(in srgb, var(--color-accent) 26%, transparent), transparent 70%),var(--color-surface);border:1px solid var(--color-line)}',
    '.cta .hero-actions{justify-content:center}',
    '.cta p{color:var(--color-muted);max-width:56ch;margin-inline:auto}',
    // Forms
    '.form{display:grid;gap:1rem;background:var(--color-surface);border:1px solid var(--color-line);border-radius:var(--radius);padding:var(--space-m)}',
    '.field{display:grid;gap:.4rem;font-weight:600;font-size:var(--step-n1)}',
    '.input,.textarea,.field input,.field textarea,.field select{font:inherit;font-size:var(--step-0);color:var(--color-text);background:var(--color-bg);border:1px solid color-mix(in srgb, var(--color-text) 22%, transparent);border-radius:var(--radius-sm);padding:.8rem .95rem;width:100%}',
    '.textarea,.field textarea{min-height:130px;resize:vertical}',
    '.input:focus,.textarea:focus,.field input:focus,.field textarea:focus,.field select:focus{outline:none;border-color:var(--color-primary-ink);box-shadow:0 0 0 4px color-mix(in srgb, var(--color-primary) 22%, transparent)}',
    // Media
    '.ph{position:relative;overflow:hidden;border-radius:var(--radius);aspect-ratio:var(--ph-ratio,4/3);border:1px solid var(--color-line);box-shadow:var(--shadow);margin:0;'
      + 'background:linear-gradient(135deg,color-mix(in srgb, var(--color-primary) 60%, var(--color-surface)),color-mix(in srgb, var(--color-accent) 55%, var(--color-surface)))}',
    '.ph svg,.ph img{position:absolute;inset:0;inline-size:100%;block-size:100%;object-fit:cover}',
    '.ph-label{position:absolute;inset-inline-start:.8rem;inset-block-end:.7rem;padding:.25rem .65rem;border-radius:999px;font-size:var(--step-n2);font-weight:700;color:#fff;background:rgba(0,0,0,.5);backdrop-filter:blur(6px)}',
    '.ph-avatar{--ph-ratio:1/1;border-radius:50%;max-inline-size:120px;margin-inline:auto}',
    '.ph-hero{--ph-ratio:5/4}',
    '.ph-product{--ph-ratio:4/3}',
    '.map{display:grid;gap:.5rem}',
    '.map iframe,.map .ph{inline-size:100%;aspect-ratio:16/10;border:1px solid var(--color-line);border-radius:var(--radius);background:var(--color-surface)}',
    '.map-links{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.5rem;font-size:var(--step-n2);color:var(--color-muted)}',
    ...cardRules(theme?.cardStyle ?? 'elevated'),
    // Responsive grid
    '@media (min-width:640px){.grid-2,.grid-3,.grid-4{grid-template-columns:repeat(2,1fr)}.gallery{grid-template-columns:repeat(3,1fr)}.steps{grid-template-columns:repeat(2,1fr)}.bento{grid-template-columns:repeat(2,1fr)}.footer-grid{grid-template-columns:2fr 1fr 1fr}}',
    '@media (min-width:960px){.grid-3{grid-template-columns:repeat(3,1fr)}.grid-4{grid-template-columns:repeat(4,1fr)}.split{grid-template-columns:1.05fr 1fr}.steps{grid-template-columns:repeat(4,1fr)}'
      + '.bento{grid-template-columns:repeat(4,1fr);grid-auto-rows:minmax(200px,auto)}.span-2{grid-column:span 2}.row-2{grid-row:span 2}}',
    '@media (max-width:759px){.nav-toggle{display:inline-flex}.site-nav{display:none;position:absolute;inset-inline:0;top:100%;flex-direction:column;align-items:stretch;padding:.75rem 1.25rem 1.25rem;background:var(--color-bg);border-block-end:1px solid var(--color-line);box-shadow:var(--shadow)}.site-nav.open{display:flex}.site-nav a{padding:.8rem 1rem;font-size:var(--step-0)}.hero-actions .btn{flex:1 1 100%}}',
    // Motion: entrance on load and scroll-driven reveal where supported; nothing hides content when unsupported.
    '@keyframes sina-rise{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}',
    '@keyframes sina-fade{from{opacity:0}to{opacity:1}}',
    '@keyframes sina-reveal{from{opacity:0;transform:translateY(28px) scale(.985)}to{opacity:1;transform:none}}',
    '@media (prefers-reduced-motion:no-preference){',
    '.hero-copy > *{animation:sina-rise .9s var(--ease-out) both}',
    '.hero-copy > :nth-child(2){animation-delay:.08s}.hero-copy > :nth-child(3){animation-delay:.16s}.hero-copy > :nth-child(4){animation-delay:.24s}.hero-copy > :nth-child(5){animation-delay:.32s}',
    '.hero-media,.hero .split > .ph{animation:sina-fade 1.2s ease .2s both}',
    '@supports (animation-timeline: view()){',
    '.section:not(.hero) .card,.section:not(.hero) .testimonial,.section:not(.hero) .step,.section:not(.hero) .stat,.section:not(.hero) .gallery-item,.section:not(.hero) .faq-item,.section:not(.hero) .section-title,.section:not(.hero) .section-lead,.section:not(.hero) .cta,.reveal'
      + '{animation:sina-reveal linear both;animation-timeline:view();animation-range:entry 0% cover 28%}',
    '}',
    '}',
    '@media (prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}}',
    '@media print{.site-header,.nav-toggle,.icon-btn{display:none}body{background:#fff;color:#000}}',
    '',
  ].join('\n');
}

export function renderLayoutTsx(): string {
  return [
    "import { useEffect, useState } from 'react';",
    "import type { ReactNode } from 'react';",
    "import { Link, NavLink, useLocation } from 'react-router-dom';",
    "import { site } from '../siteConfig';",
    "import Icon from './Icon';",
    '',
    "type Mode = 'base' | 'alt';",
    '',
    'function initialMode(): Mode {',
    "  if (typeof window === 'undefined' || !window.matchMedia) return 'base';",
    "  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;",
    "  return !site.baseDark && prefersDark ? 'alt' : 'base';",
    '}',
    '',
    'export default function Layout({ children }: { children: ReactNode }) {',
    '  const [open, setOpen] = useState(false);',
    '  const [mode, setMode] = useState<Mode>(initialMode);',
    '  const location = useLocation();',
    "  const fa = site.language === 'fa';",
    '  const dark = (mode === \'base\') === site.baseDark;',
    "  const labels = fa",
    "    ? { menu: 'منو', skip: 'رفتن به محتوا', mode: dark ? 'حالت روشن' : 'حالت تیره', pages: 'صفحه‌ها', made: 'ساخته‌شده با SINA AI STUDIO' }",
    "    : { menu: 'Menu', skip: 'Skip to content', mode: dark ? 'Light mode' : 'Dark mode', pages: 'Pages', made: 'Made with SINA AI STUDIO' };",
    '',
    '  useEffect(() => {',
    "    if (mode === 'alt') document.documentElement.setAttribute('data-mode', 'alt');",
    "    else document.documentElement.removeAttribute('data-mode');",
    '  }, [mode]);',
    '',
    '  useEffect(() => {',
    '    const page = site.pages.find((item) => item.path === location.pathname);',
    "    document.title = page && page.path !== '/' ? page.title + ' · ' + site.name : site.name + ' · ' + site.tagline;",
    '    window.scrollTo(0, 0);',
    '  }, [location.pathname]);',
    '',
    '  return (',
    '    <div dir={site.dir} lang={site.language}>',
    '      <a className="skip-link" href="#main">{labels.skip}</a>',
    '      <header className="site-header">',
    '        <div className="container">',
    '          <Link to="/" className="brand" onClick={() => setOpen(false)}>',
    '            <span className="brand-mark" aria-hidden="true">{site.name.trim().charAt(0)}</span>',
    '            {site.name}',
    '          </Link>',
    "          <nav id=\"site-nav\" className={open ? 'site-nav open' : 'site-nav'} aria-label={labels.pages}>",
    '            {site.pages.map((page) => (',
    "              <NavLink key={page.id} to={page.path} end={page.path === '/'} onClick={() => setOpen(false)}>{page.title}</NavLink>",
    '            ))}',
    '          </nav>',
    '          <div className="header-actions">',
    "            <button type=\"button\" className=\"icon-btn\" aria-label={labels.mode} title={labels.mode} onClick={() => setMode((value) => (value === 'base' ? 'alt' : 'base'))}>",
    "              <Icon name={dark ? 'sun' : 'moon'} />",
    '            </button>',
    '            <button type="button" className="nav-toggle" aria-expanded={open} aria-controls="site-nav" onClick={() => setOpen((value) => !value)}>',
    "              <Icon name={open ? 'x' : 'menu'} /> {labels.menu}",
    '            </button>',
    '          </div>',
    '        </div>',
    '      </header>',
    '      <main id="main">{children}</main>',
    '      <footer className="site-footer">',
    '        <div className="container">',
    '          <div className="footer-grid">',
    '            <div>',
    '              <Link to="/" className="brand"><span className="brand-mark" aria-hidden="true">{site.name.trim().charAt(0)}</span>{site.name}</Link>',
    '              <p style={{ marginBlockStart: \'0.8rem\', maxWidth: \'40ch\' }}>{site.tagline}</p>',
    '            </div>',
    '            <div>',
    '              <h4>{labels.pages}</h4>',
    '              <ul className="footer-links">',
    '                {site.pages.map((page) => <li key={page.id}><Link to={page.path}>{page.title}</Link></li>)}',
    '              </ul>',
    '            </div>',
    '            <div>',
    '              <h4>{site.name}</h4>',
    '              <p>{site.description || site.tagline}</p>',
    '            </div>',
    '          </div>',
    '          <div className="footer-bottom">',
    '            <span>© {new Date().getFullYear()} {site.name}</span>',
    '            <span>{labels.made}</span>',
    '          </div>',
    '        </div>',
    '      </footer>',
    '    </div>',
    '  );',
    '}',
    '',
  ].join('\n');
}

/** Lucide icon component (ISC). Names outside the bundled subset fall back to "sparkles". */
export function renderIconTsx(): string {
  const names = Object.keys(LUCIDE_ICONS);
  const data = names.map((name) => `  '${name}': ${JSON.stringify(LUCIDE_ICONS[name])},`);
  return [
    '// Icons from Lucide (https://lucide.dev), ISC License, Copyright (c) Lucide Icons and Contributors;',
    '// some derived from Feather (MIT, Copyright (c) 2013-present Cole Bemis).',
    "import { createElement } from 'react';",
    '',
    'type IconElement = [string, Record<string, string>];',
    '',
    'const ICONS: Record<string, IconElement[]> = {',
    ...data,
    '};',
    '',
    'export const ICON_NAMES = Object.keys(ICONS);',
    '',
    'interface IconProps { name: string; size?: number; label?: string; className?: string }',
    '',
    'function toProps(attrs: Record<string, string>, key: number): Record<string, string | number> {',
    '  const props: Record<string, string | number> = { key };',
    '  for (const [name, value] of Object.entries(attrs)) props[name.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase())] = value;',
    '  return props;',
    '}',
    '',
    "export default function Icon({ name, size = 24, label, className = 'icon' }: IconProps) {",
    "  const elements = ICONS[name] || ICONS[name.toLowerCase().replace(/[^a-z0-9]+/g, '-')] || ICONS.sparkles;",
    '  return (',
    '    <svg className={className} data-icon={name} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}',
    '      strokeLinecap="round" strokeLinejoin="round" role={label ? \'img\' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>',
    '      {elements.map(([tag, attrs], index) => createElement(tag, toProps(attrs, index)))}',
    '    </svg>',
    '  );',
    '}',
    '',
  ].join('\n');
}

/**
 * Image placeholder drawn as inline SVG from the site palette: no network, no
 * licence questions, and it renders inside the preview sandbox's strict CSP.
 */
export function renderPlaceholderTsx(): string {
  return [
    "export type PlaceholderKind = 'hero' | 'gallery' | 'team' | 'avatar' | 'product' | 'map';",
    '',
    'interface PlaceholderProps { kind?: PlaceholderKind; label?: string; seed?: number }',
    '',
    'function shapes(kind: PlaceholderKind, seed: number) {',
    '  const s = (n: number) => ((seed * 37 + n * 53) % 100) / 100;',
    "  if (kind === 'avatar' || kind === 'team') {",
    '    return (',
    '      <g fill="rgba(255,255,255,0.85)">',
    '        <circle cx="200" cy="120" r="56" />',
    '        <path d="M90 300c10-70 60-105 110-105s100 35 110 105z" />',
    '      </g>',
    '    );',
    '  }',
    "  if (kind === 'map') {",
    '    return (',
    '      <g stroke="rgba(255,255,255,0.55)" strokeWidth="6" fill="none">',
    '        <path d="M0 220 C80 180 140 260 220 210 S340 150 400 190" />',
    '        <path d="M60 0 L120 300 M260 0 L300 300" />',
    '        <circle cx="210" cy="150" r="18" fill="rgba(255,255,255,0.9)" stroke="none" />',
    '      </g>',
    '    );',
    '  }',
    "  if (kind === 'product') {",
    '    return (',
    '      <g>',
    '        <ellipse cx="200" cy="250" rx="110" ry="18" fill="rgba(0,0,0,0.22)" />',
    '        <rect x="135" y="70" width="130" height="170" rx="26" fill="rgba(255,255,255,0.82)" />',
    '        <rect x="160" y="100" width="80" height="12" rx="6" fill="rgba(0,0,0,0.18)" />',
    '      </g>',
    '    );',
    '  }',
    '  return (',
    '    <g>',
    '      <circle cx={300 - s(1) * 60} cy={70 + s(2) * 30} r={30 + s(3) * 16} fill="rgba(255,255,255,0.85)" />',
    '      <path d="M0 300 L0 210 L110 120 L190 200 L250 150 L400 260 L400 300 Z" fill="rgba(0,0,0,0.20)" />',
    '      <path d="M0 300 L0 250 L130 170 L230 240 L310 200 L400 280 L400 300 Z" fill="rgba(255,255,255,0.28)" />',
    '    </g>',
    '  );',
    '}',
    '',
    "export default function Placeholder({ kind = 'gallery', label, seed = 1 }: PlaceholderProps) {",
    "  const className = 'ph ph-' + kind;",
    '  return (',
    '    <div className={className} role="img" aria-label={label || kind}>',
    '      <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">',
    '        {shapes(kind, seed)}',
    '      </svg>',
    '      {label ? <span className="ph-label">{label}</span> : null}',
    '    </div>',
    '  );',
    '}',
    '',
  ].join('\n');
}

/**
 * OpenStreetMap map. With coordinates the user supplied (site.location.lat/lon)
 * it embeds openstreetmap.org's own embed page (interactive, viewed by a human;
 * no tile scraping, no geocoding API). Without coordinates it shows a drawn map
 * and a link that searches the address on openstreetmap.org. Attribution
 * "© OpenStreetMap contributors" is always visible, as the OSMF requires.
 */
export function renderMapEmbedTsx(): string {
  return [
    "import { site } from '../siteConfig';",
    "import Placeholder from './Placeholder';",
    '',
    'interface MapEmbedProps { label?: string }',
    '',
    "const OSM = 'https://www.openstreetmap.org';",
    '',
    'export default function MapEmbed({ label }: MapEmbedProps) {',
    "  const place = (site as { location?: { label: string; lat?: number; lon?: number } }).location;",
    "  const fa = site.language === 'fa';",
    "  const query = (place && place.label) || label || site.name;",
    '  const hasPoint = Boolean(place && typeof place.lat === \'number\' && typeof place.lon === \'number\');',
    '  const lat = hasPoint ? Number(place!.lat) : 0;',
    '  const lon = hasPoint ? Number(place!.lon) : 0;',
    '  const d = 0.006;',
    "  const embed = OSM + '/export/embed.html?bbox=' + [lon - d, lat - d, lon + d, lat + d].map((n) => n.toFixed(5)).join('%2C') + '&layer=mapnik&marker=' + lat.toFixed(5) + '%2C' + lon.toFixed(5);",
    "  const open = hasPoint ? OSM + '/?mlat=' + lat.toFixed(5) + '&mlon=' + lon.toFixed(5) + '#map=16/' + lat.toFixed(5) + '/' + lon.toFixed(5) : OSM + '/search?query=' + encodeURIComponent(query);",
    '  return (',
    '    <div className="map">',
    '      {hasPoint',
    "        ? <iframe title={(fa ? 'نقشه: ' : 'Map: ') + query} src={embed} loading=\"lazy\" referrerPolicy=\"strict-origin-when-cross-origin\" />",
    '        : <Placeholder kind="map" label={query} />}',
    '      <div className="map-links">',
    "        <a href={open} target=\"_blank\" rel=\"noopener noreferrer\">{fa ? 'دیدن در اوپن‌استریت‌مپ' : 'Open in OpenStreetMap'}</a>",
    "        <span>© <a href={OSM + '/copyright'} target=\"_blank\" rel=\"noopener noreferrer\">OpenStreetMap</a> {fa ? 'مشارکت‌کنندگان' : 'contributors'}</span>",
    '      </div>',
    '    </div>',
    '  );',
    '}',
    '',
  ].join('\n');
}

export const SHELL_FILES = [
  'src/styles.css', 'src/components/Layout.tsx', 'src/components/Placeholder.tsx', 'src/components/Icon.tsx', 'src/components/MapEmbed.tsx',
] as const;

/** Components every page may import; added to older sites when they are edited. */
export function renderComponentFiles(): Record<string, string> {
  return {
    'src/components/Placeholder.tsx': renderPlaceholderTsx(),
    'src/components/Icon.tsx': renderIconTsx(),
    'src/components/MapEmbed.tsx': renderMapEmbedTsx(),
  };
}

export function renderShellFiles(plan: SitePlan & { theme?: string }): Record<string, string> {
  return {
    'src/styles.css': renderDesignSystemCss(plan),
    'src/components/Layout.tsx': renderLayoutTsx(),
    ...renderComponentFiles(),
  };
}
