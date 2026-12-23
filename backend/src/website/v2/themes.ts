import type { SitePlan } from './types';
import { contrastRatio, isDarkColor, readableOn } from './color';

/**
 * Website Builder themes and section templates (step 3 "UI design" and step 2
 * "sections plan" of the WEB world). A theme fixes the palette, typefaces,
 * shape and motion deterministically, so the site looks like the theme the
 * user picked instead of whatever colours the model invents.
 *
 * Every theme has a second palette (`alt`): light themes get a dark mode and
 * dark themes a light mode. Generated sites show a toggle between the two.
 * Contrast is enforced by construction in design.ts (see color.ts) and
 * checked for every theme and mode by tests.
 */

export type FontStyle = SitePlan['fontStyle'];
export type Palette = SitePlan['palette'];

/** Bundled, self-hosted variable fonts (all SIL Open Font License 1.1; see fonts.ts). */
export type FontId = 'inter' | 'manrope' | 'space-grotesk' | 'fraunces' | 'playfair-display' | 'nunito' | 'jetbrains-mono' | 'vazirmatn';

export type CardStyle = 'elevated' | 'outline' | 'glass' | 'flat';
export type HeroVariant = 'split' | 'centered' | 'image';

export interface WebsiteTheme {
  id: string;
  palette: Palette;
  /** The other colour mode (dark for light themes, light for dark themes). */
  alt: Palette;
  fontStyle: FontStyle;
  /** Display face for headings and body face, Latin sites. Persian sites always use Vazirmatn. */
  headingFont: FontId;
  bodyFont: FontId;
  /** Corner radius scale in px. */
  radius: number;
  /** Modular type scale ratio at desktop width (mobile uses a tighter 1.2). */
  scale: number;
  cardStyle: CardStyle;
  heroVariant: HeroVariant;
  /** Uppercase, letter-spaced eyebrows and buttons (editorial / luxury feel). */
  caps: boolean;
  /** Words handed to the planner and page writer to steer tone and imagery. */
  mood: string;
}

export const WEBSITE_THEMES: Record<string, WebsiteTheme> = {
  nebula: {
    id: 'nebula',
    palette: { primary: '#f5b83d', accent: '#4fc3ff', background: '#070a1a', surface: '#121834', text: '#f4f1e8' },
    alt: { primary: '#a16207', accent: '#0369a1', background: '#f7f5ef', surface: '#ffffff', text: '#14120c' },
    fontStyle: 'sans', headingFont: 'manrope', bodyFont: 'inter',
    radius: 18, scale: 1.3, cardStyle: 'elevated', heroVariant: 'split', caps: false,
    mood: 'cinematic deep-space night, gold highlights, premium and bold',
  },
  aurora: {
    id: 'aurora',
    palette: { primary: '#8b5cf6', accent: '#22d3ee', background: '#0b0f1f', surface: '#161b33', text: '#eef1ff' },
    alt: { primary: '#6d28d9', accent: '#0e7490', background: '#f6f5ff', surface: '#ffffff', text: '#140f2e' },
    fontStyle: 'rounded', headingFont: 'nunito', bodyFont: 'nunito',
    radius: 20, scale: 1.28, cardStyle: 'elevated', heroVariant: 'centered', caps: false,
    mood: 'modern tech startup, violet and cyan glow, friendly and energetic',
  },
  minimal: {
    id: 'minimal',
    palette: { primary: '#111827', accent: '#2563eb', background: '#ffffff', surface: '#f3f4f6', text: '#111827' },
    alt: { primary: '#f3f4f6', accent: '#60a5fa', background: '#0b0d12', surface: '#151922', text: '#eef0f4' },
    fontStyle: 'sans', headingFont: 'inter', bodyFont: 'inter',
    radius: 12, scale: 1.25, cardStyle: 'outline', heroVariant: 'split', caps: false,
    mood: 'clean minimal light design, lots of white space, calm and professional',
  },
  ocean: {
    id: 'ocean',
    palette: { primary: '#0ea5e9', accent: '#14b8a6', background: '#f0f9ff', surface: '#ffffff', text: '#0c1a2b' },
    alt: { primary: '#38bdf8', accent: '#2dd4bf', background: '#06131f', surface: '#0d2133', text: '#e6f4ff' },
    fontStyle: 'rounded', headingFont: 'nunito', bodyFont: 'inter',
    radius: 16, scale: 1.25, cardStyle: 'elevated', heroVariant: 'split', caps: false,
    mood: 'fresh airy blue, trustworthy and welcoming',
  },
  sunset: {
    id: 'sunset',
    palette: { primary: '#f97316', accent: '#e11d48', background: '#fff7ed', surface: '#ffffff', text: '#2a1608' },
    alt: { primary: '#fb923c', accent: '#fb7185', background: '#1a0f08', surface: '#26170d', text: '#fdf0e4' },
    fontStyle: 'serif', headingFont: 'fraunces', bodyFont: 'inter',
    radius: 14, scale: 1.28, cardStyle: 'elevated', heroVariant: 'split', caps: false,
    mood: 'warm sunset tones, hospitality, food and lifestyle',
  },
  forest: {
    id: 'forest',
    palette: { primary: '#16a34a', accent: '#ca8a04', background: '#0d1a12', surface: '#15281c', text: '#ecf5ee' },
    alt: { primary: '#15803d', accent: '#a16207', background: '#f4f8f3', surface: '#ffffff', text: '#10231a' },
    fontStyle: 'serif', headingFont: 'fraunces', bodyFont: 'manrope',
    radius: 14, scale: 1.25, cardStyle: 'outline', heroVariant: 'image', caps: false,
    mood: 'natural, organic and grounded, green and earthy gold',
  },
  glass: {
    id: 'glass',
    palette: { primary: '#7dd3fc', accent: '#c084fc', background: '#070b14', surface: '#111a2e', text: '#eef2ff' },
    alt: { primary: '#0369a1', accent: '#7c3aed', background: '#eef2f9', surface: '#ffffff', text: '#0b1220' },
    fontStyle: 'sans', headingFont: 'space-grotesk', bodyFont: 'inter',
    radius: 22, scale: 1.3, cardStyle: 'glass', heroVariant: 'centered', caps: false,
    mood: 'dark frosted glass, soft neon light, depth and blur, futuristic product',
  },
  editorial: {
    id: 'editorial',
    palette: { primary: '#b42318', accent: '#1f4d3a', background: '#f7f4ee', surface: '#ffffff', text: '#161412' },
    alt: { primary: '#f0715f', accent: '#7fc4a0', background: '#12110f', surface: '#1c1a17', text: '#f2ede4' },
    fontStyle: 'serif', headingFont: 'fraunces', bodyFont: 'inter',
    radius: 4, scale: 1.333, cardStyle: 'outline', heroVariant: 'centered', caps: true,
    mood: 'magazine editorial, confident serif headlines, ink on paper, thoughtful and literary',
  },
  startup: {
    id: 'startup',
    palette: { primary: '#6d28d9', accent: '#f43f5e', background: '#ffffff', surface: '#f5f3ff', text: '#0f0a1f' },
    alt: { primary: '#a78bfa', accent: '#fb7185', background: '#0c0a18', surface: '#171329', text: '#f4f1ff' },
    fontStyle: 'sans', headingFont: 'space-grotesk', bodyFont: 'inter',
    radius: 14, scale: 1.333, cardStyle: 'elevated', heroVariant: 'split', caps: false,
    mood: 'bold startup launch, punchy headlines, high energy, product-led SaaS',
  },
  luxury: {
    id: 'luxury',
    palette: { primary: '#d4af37', accent: '#b08d57', background: '#0d0b08', surface: '#17130d', text: '#f3ead8' },
    alt: { primary: '#8a6a12', accent: '#6b4f2a', background: '#faf6ee', surface: '#ffffff', text: '#1d1810' },
    fontStyle: 'serif', headingFont: 'playfair-display', bodyFont: 'manrope',
    radius: 2, scale: 1.333, cardStyle: 'outline', heroVariant: 'image', caps: true,
    mood: 'quiet luxury, black and gold, refined serif, generous space, exclusive and calm',
  },
  'persian-minimal': {
    id: 'persian-minimal',
    palette: { primary: '#0f766e', accent: '#b45309', background: '#fbfaf7', surface: '#ffffff', text: '#1b1f24' },
    alt: { primary: '#5eead4', accent: '#fbbf24', background: '#0f1416', surface: '#182024', text: '#eef3f1' },
    fontStyle: 'sans', headingFont: 'vazirmatn', bodyFont: 'vazirmatn',
    radius: 10, scale: 1.25, cardStyle: 'flat', heroVariant: 'split', caps: false,
    mood: 'minimal Persian design, turquoise and saffron accents, calm, airy, elegant Vazirmatn type',
  },
  pastel: {
    id: 'pastel',
    palette: { primary: '#db2777', accent: '#7c3aed', background: '#fdf6f0', surface: '#ffffff', text: '#2b2135' },
    alt: { primary: '#f472b6', accent: '#a78bfa', background: '#17121c', surface: '#221a29', text: '#f8eef6' },
    fontStyle: 'rounded', headingFont: 'nunito', bodyFont: 'nunito',
    radius: 24, scale: 1.25, cardStyle: 'flat', heroVariant: 'centered', caps: false,
    mood: 'soft pastel, playful and warm, rounded shapes, creators, kids and wellness',
  },
  noir: {
    id: 'noir',
    palette: { primary: '#fafafa', accent: '#facc15', background: '#0a0a0a', surface: '#141414', text: '#fafafa' },
    alt: { primary: '#0a0a0a', accent: '#a16207', background: '#ffffff', surface: '#f4f4f4', text: '#0a0a0a' },
    fontStyle: 'sans', headingFont: 'space-grotesk', bodyFont: 'inter',
    radius: 0, scale: 1.414, cardStyle: 'outline', heroVariant: 'centered', caps: true,
    mood: 'monochrome brutalist, huge type, stark contrast, one yellow accent, studios and agencies',
  },
};

export const THEME_IDS = Object.keys(WEBSITE_THEMES) as [string, ...string[]];

export const SITE_TYPES = ['business', 'portfolio', 'product', 'restaurant', 'event', 'personal', 'blog', 'other'] as const;

const ICON_HINT = '<Icon name="..." /> (Lucide icon, see the icon list)';

/** Section kinds the user can pick in the sections plan, each with a writing recipe for the page generator. */
export const SECTION_TEMPLATES: Record<string, string> = {
  hero: 'hero: <section className="section hero hero-split"> with a "split" div: a "hero-copy" div (eyebrow badge, hero-title, hero-subtitle, hero-actions with a btn btn-primary and a btn btn-outline, then a small "hero-proof" line such as a rating or customer count) and a <Placeholder kind="hero"> on the other side',
  'hero-centered': 'hero-centered: <section className="section hero hero-centered"> with a centred "hero-copy" (eyebrow, hero-title, hero-subtitle, hero-actions) followed by a wide <Placeholder kind="hero"> inside a "hero-media" div',
  'hero-image': 'hero-image: <section className="section hero hero-image"> whose first child is a "hero-media" div holding <Placeholder kind="hero">, followed by a "hero-copy" div (eyebrow, hero-title, hero-subtitle, hero-actions); CSS lays the copy over the darkened image',
  features: `features: section-title, section-lead and a grid grid-3 of 3-6 cards, each with ${ICON_HINT} inside a "feature-icon" span, a card-title and one muted sentence`,
  bento: `bento: section-title, section-lead and a "bento" grid of 5 "bento-item" cards; the first also has className "span-2 row-2" and contains a <Placeholder kind="product">, the others an ${ICON_HINT} in a "feature-icon" span, a card-title and a short sentence`,
  logos: 'logos: a short muted line ("Trusted by …") and a "logos" row of 5-6 invented partner names as <span className="logo-word"> wordmarks (text only, no images)',
  about: 'about: a "split" div with the story copy on one side and a <Placeholder kind="team"> on the other, plus a grid grid-3 of 3 "stat" blocks (a <strong> number and a muted label)',
  services: `services: grid grid-3 of service cards with ${ICON_HINT} in a "feature-icon" span, a card-title, a short description and a price or duration in a badge`,
  gallery: 'gallery: a "gallery" grid of 6 <figure className="gallery-item"> tiles, each a <Placeholder kind="gallery" seed={n}> with a <figcaption>',
  pricing: 'pricing: grid grid-3 of 3 plan cards (className "card price-card", the middle one also "featured" with a "badge" saying most popular), each with a plan name, a price (className "price" with a <small> period), a "list" of 3-5 benefits and a full-width btn (btn-primary on the featured plan, btn-outline otherwise)',
  testimonials: 'testimonials: grid grid-3 of 3 <figure className="testimonial"> with a "stars" row of 5 <Icon name="star" />, a <blockquote>, and a <figcaption> holding a <Placeholder kind="avatar"> plus the person\'s name and role',
  team: 'team: grid grid-4 (or grid-3) of "team-card" cards with <Placeholder kind="avatar" seed={n}>, a card-title name and a muted role',
  faq: 'faq: a "faq" list of 4-6 <details className="faq-item"><summary>question</summary><p>answer</p></details>',
  steps: 'steps: an ordered "steps" list of 3-4 "step" items, each with a title and a sentence (CSS numbers them)',
  stats: 'stats: a "stats-band" grid grid-4 of "stat" blocks with big numbers (<strong>) and muted labels',
  cta: 'cta: a centred "cta" band with a section-title, one sentence and hero-actions with a btn btn-primary (and optionally a btn btn-outline)',
  contact: 'contact: a "split" div with a "contact-list" of details (address, phone, email, hours written directly, each with an <Icon>) and a <MapEmbed /> under them, and a "form" with labelled "field" inputs, a textarea and a submit btn; onSubmit calls event.preventDefault() and shows a thank-you message from useState',
  map: 'map: section-title, the address in one muted line and <MapEmbed /> (import MapEmbed from "../components/MapEmbed")',
  blog: 'blog: grid grid-3 of <article className="card post-card"> each with a <Placeholder kind="gallery" seed={n}>, a "post-meta" line (date · read time), a card-title and an excerpt, plus a read-more <Link>',
  menu: 'menu: grid grid-2 of menu category cards, each a card-title and a "menu-list" of dishes (<li> with a "menu-item" row: dish name, dotted "menu-dots" span and price, then a muted description)',
  content: 'content: a readable "prose" column with a section-title and 2-3 paragraphs',
};

export const SECTION_KINDS = Object.keys(SECTION_TEMPLATES) as [string, ...string[]];

export function sectionRecipe(kind: string): string | undefined {
  const key = String(kind || '').toLowerCase().trim();
  if (SECTION_TEMPLATES[key]) return SECTION_TEMPLATES[key];
  const alias: Record<string, string> = {
    testimonial: 'testimonials', reviews: 'testimonials', price: 'pricing', plans: 'pricing', questions: 'faq',
    portfolio: 'gallery', work: 'gallery', projects: 'gallery', process: 'steps', 'how-it-works': 'steps',
    story: 'about', intro: 'hero', banner: 'hero', form: 'contact', articles: 'blog', news: 'blog', products: 'services',
    'hero-split': 'hero', clients: 'logos', partners: 'logos', 'trusted-by': 'logos', location: 'map', 'find-us': 'map',
    numbers: 'stats', highlights: 'bento', grid: 'bento',
  };
  return alias[key] ? SECTION_TEMPLATES[alias[key]] : undefined;
}

export function themeFor(id?: string): WebsiteTheme | undefined {
  return id ? WEBSITE_THEMES[id] : undefined;
}

export function isDarkBackground(hex: string): boolean {
  return isDarkColor(hex);
}

/** Text colour (near-black or white) that reads best on top of a filled button. */
export function onColor(hex: string): string {
  return readableOn(hex);
}

export { contrastRatio };
