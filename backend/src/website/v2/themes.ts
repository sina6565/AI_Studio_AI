import type { SitePlan } from './types';

/**
 * Website Builder themes and section templates (step 3 "UI design" and step 2
 * "sections plan" of the WEB world). A theme fixes the palette and type
 * style deterministically, so the site looks like the theme the user picked
 * instead of whatever colours the model invents.
 */

export type FontStyle = SitePlan['fontStyle'];

export interface WebsiteTheme {
  id: string;
  palette: SitePlan['palette'];
  fontStyle: FontStyle;
  /** Corner radius scale in px. */
  radius: number;
  /** Words handed to the planner and page writer to steer tone and imagery. */
  mood: string;
}

export const WEBSITE_THEMES: Record<string, WebsiteTheme> = {
  nebula: {
    id: 'nebula',
    palette: { primary: '#f5b83d', accent: '#4fc3ff', background: '#070a1a', surface: '#121834', text: '#f4f1e8' },
    fontStyle: 'sans',
    radius: 18,
    mood: 'cinematic deep-space night, gold highlights, premium and bold',
  },
  aurora: {
    id: 'aurora',
    palette: { primary: '#8b5cf6', accent: '#22d3ee', background: '#0b0f1f', surface: '#161b33', text: '#eef1ff' },
    fontStyle: 'rounded',
    radius: 20,
    mood: 'modern tech startup, violet and cyan glow, friendly and energetic',
  },
  minimal: {
    id: 'minimal',
    palette: { primary: '#111827', accent: '#2563eb', background: '#ffffff', surface: '#f3f4f6', text: '#111827' },
    fontStyle: 'sans',
    radius: 12,
    mood: 'clean minimal light design, lots of white space, calm and professional',
  },
  ocean: {
    id: 'ocean',
    palette: { primary: '#0ea5e9', accent: '#14b8a6', background: '#f0f9ff', surface: '#ffffff', text: '#0c1a2b' },
    fontStyle: 'rounded',
    radius: 16,
    mood: 'fresh airy blue, trustworthy and welcoming',
  },
  sunset: {
    id: 'sunset',
    palette: { primary: '#f97316', accent: '#e11d48', background: '#fff7ed', surface: '#ffffff', text: '#2a1608' },
    fontStyle: 'serif',
    radius: 14,
    mood: 'warm sunset tones, hospitality, food and lifestyle',
  },
  forest: {
    id: 'forest',
    palette: { primary: '#16a34a', accent: '#ca8a04', background: '#0d1a12', surface: '#15281c', text: '#ecf5ee' },
    fontStyle: 'serif',
    radius: 14,
    mood: 'natural, organic and grounded, green and earthy gold',
  },
};

export const THEME_IDS = Object.keys(WEBSITE_THEMES) as [string, ...string[]];

export const SITE_TYPES = ['business', 'portfolio', 'product', 'restaurant', 'event', 'personal', 'blog', 'other'] as const;

/** Section kinds the user can pick in the sections plan, each with a writing recipe for the page generator. */
export const SECTION_TEMPLATES: Record<string, string> = {
  hero: 'hero: <section className="section hero"> with an eyebrow badge, a strong hero-title, a hero-subtitle and hero-actions with a btn btn-primary and a btn btn-outline; put a <Placeholder kind="hero"> beside the copy inside a "split" div',
  features: 'features: section-title, section-lead and a grid grid-3 of 3-6 cards, each with an emoji icon in a "feature-icon" span, a card-title and one muted sentence',
  about: 'about: a "split" div with the story copy on one side and a <Placeholder kind="team"> on the other, plus 3 stat blocks (className "stat" with a <strong> number and a muted label)',
  services: 'services: grid grid-3 of service cards with a card-title, a short description and a price or duration in a badge',
  gallery: 'gallery: a "gallery" grid of 6 <Placeholder kind="gallery"> tiles, each with a short caption label',
  pricing: 'pricing: grid grid-3 of 3 plan cards (className "card price-card", the middle one also "featured"), each with a price (className "price"), a list of 3-5 benefits and a btn',
  testimonials: 'testimonials: grid grid-3 of 3 testimonial figures (className "testimonial") with a quote, the person\'s name and role',
  team: 'team: grid grid-3 of team cards with <Placeholder kind="avatar"> , name and role',
  faq: 'faq: 4-6 <details className="faq-item"><summary>question</summary><p>answer</p></details>',
  steps: 'steps: an ordered "steps" list of 3-4 "step" items, each with a number badge, a title and a sentence',
  stats: 'stats: a grid grid-3 (or 4) of "stat" blocks with big numbers and muted labels',
  cta: 'cta: a centred "cta" band with a section-title, one sentence and a btn btn-primary',
  contact: 'contact: a "split" div with contact details (address, phone, email, hours written directly) and a "form" with labelled "field" inputs, a textarea and a submit btn; onSubmit calls event.preventDefault() and shows a thank-you message from useState',
  blog: 'blog: grid grid-3 of article cards with a <Placeholder kind="gallery">, a date badge, a card-title and an excerpt',
  menu: 'menu: menu categories, each a card with a list of dishes, short descriptions and prices',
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
  };
  return alias[key] ? SECTION_TEMPLATES[alias[key]] : undefined;
}

export function themeFor(id?: string): WebsiteTheme | undefined {
  return id ? WEBSITE_THEMES[id] : undefined;
}

function luminance(hex: string): number {
  const value = hex.replace('#', '');
  const channels = [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export function isDarkBackground(hex: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? luminance(hex) < 0.35 : true;
}

/** Text colour (dark or light) that reads on top of a filled button. */
export function onColor(hex: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(hex) && luminance(hex) > 0.45 ? '#111111' : '#ffffff';
}
