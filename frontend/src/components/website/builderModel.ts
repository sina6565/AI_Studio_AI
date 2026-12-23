/**
 * Pure model of the step-by-step website builder (WEB world):
 * 1 idea & sketch → 2 sections plan → 3 UI design → 4 page builder (generate)
 * → 5 responsive preview & edit → 6 export & publish.
 */

export const BUILDER_STEPS = ['idea', 'plan', 'design', 'build', 'preview', 'publish'] as const;
export type BuilderStep = typeof BUILDER_STEPS[number];

export const SITE_TYPES = ['business', 'portfolio', 'product', 'restaurant', 'event', 'personal', 'blog', 'other'] as const;
export type SiteType = typeof SITE_TYPES[number];

export const SECTION_KINDS = ['hero', 'hero-centered', 'hero-image', 'features', 'bento', 'logos', 'about', 'services', 'gallery', 'pricing', 'testimonials', 'team', 'faq', 'steps', 'stats', 'cta', 'contact', 'map', 'blog', 'menu', 'content'] as const;
export type SectionKind = typeof SECTION_KINDS[number];

export const PAGE_IDEAS = ['about', 'services', 'menu', 'portfolio', 'pricing', 'blog', 'contact', 'gallery'] as const;

export type FontStyle = 'sans' | 'serif' | 'rounded' | 'mono';

export interface ThemeOption {
  id: string;
  palette: { primary: string; accent: string; background: string; surface: string; text: string };
  fontStyle: FontStyle;
}

/** Mirrors backend/src/website/v2/themes.ts; refreshed from GET /website/options when available. */
export const LOCAL_THEMES: ThemeOption[] = [
  { id: 'nebula', palette: { primary: '#f5b83d', accent: '#4fc3ff', background: '#070a1a', surface: '#121834', text: '#f4f1e8' }, fontStyle: 'sans' },
  { id: 'aurora', palette: { primary: '#8b5cf6', accent: '#22d3ee', background: '#0b0f1f', surface: '#161b33', text: '#eef1ff' }, fontStyle: 'rounded' },
  { id: 'minimal', palette: { primary: '#111827', accent: '#2563eb', background: '#ffffff', surface: '#f3f4f6', text: '#111827' }, fontStyle: 'sans' },
  { id: 'ocean', palette: { primary: '#0ea5e9', accent: '#14b8a6', background: '#f0f9ff', surface: '#ffffff', text: '#0c1a2b' }, fontStyle: 'rounded' },
  { id: 'sunset', palette: { primary: '#f97316', accent: '#e11d48', background: '#fff7ed', surface: '#ffffff', text: '#2a1608' }, fontStyle: 'serif' },
  { id: 'forest', palette: { primary: '#16a34a', accent: '#ca8a04', background: '#0d1a12', surface: '#15281c', text: '#ecf5ee' }, fontStyle: 'serif' },
  { id: 'glass', palette: { primary: '#7dd3fc', accent: '#c084fc', background: '#070b14', surface: '#111a2e', text: '#eef2ff' }, fontStyle: 'sans' },
  { id: 'editorial', palette: { primary: '#b42318', accent: '#1f4d3a', background: '#f7f4ee', surface: '#ffffff', text: '#161412' }, fontStyle: 'serif' },
  { id: 'startup', palette: { primary: '#6d28d9', accent: '#f43f5e', background: '#ffffff', surface: '#f5f3ff', text: '#0f0a1f' }, fontStyle: 'sans' },
  { id: 'luxury', palette: { primary: '#d4af37', accent: '#b08d57', background: '#0d0b08', surface: '#17130d', text: '#f3ead8' }, fontStyle: 'serif' },
  { id: 'persian-minimal', palette: { primary: '#0f766e', accent: '#b45309', background: '#fbfaf7', surface: '#ffffff', text: '#1b1f24' }, fontStyle: 'sans' },
  { id: 'pastel', palette: { primary: '#db2777', accent: '#7c3aed', background: '#fdf6f0', surface: '#ffffff', text: '#2b2135' }, fontStyle: 'rounded' },
  { id: 'noir', palette: { primary: '#fafafa', accent: '#facc15', background: '#0a0a0a', surface: '#141414', text: '#fafafa' }, fontStyle: 'sans' },
];

/** Sensible starting sections for each site type (the user can change them). */
export const DEFAULT_SECTIONS: Record<SiteType, SectionKind[]> = {
  business: ['hero', 'logos', 'services', 'about', 'testimonials', 'contact'],
  portfolio: ['hero', 'gallery', 'about', 'testimonials', 'contact'],
  product: ['hero', 'logos', 'bento', 'steps', 'pricing', 'faq', 'cta'],
  restaurant: ['hero-image', 'menu', 'about', 'gallery', 'contact'],
  event: ['hero', 'stats', 'steps', 'faq', 'cta'],
  personal: ['hero', 'about', 'gallery', 'contact'],
  blog: ['hero', 'blog', 'about', 'cta'],
  other: ['hero', 'features', 'about', 'contact'],
};

export const DEFAULT_PAGES: Record<SiteType, string[]> = {
  business: ['services', 'contact'],
  portfolio: ['portfolio', 'contact'],
  product: ['pricing'],
  restaurant: ['menu', 'contact'],
  event: [],
  personal: ['about'],
  blog: ['blog'],
  other: ['about'],
};

export interface BuilderDraft {
  prompt: string;
  language: 'auto' | 'en' | 'fa';
  siteType: SiteType;
  sections: SectionKind[];
  pages: string[];
  theme: string;
  fontStyle: FontStyle | 'theme';
  /** Map location: an address, plus coordinates when an OpenStreetMap link or "lat, lon" was pasted. */
  location?: SiteLocationDraft;
}

export interface SiteLocationDraft { label: string; lat?: number; lon?: number }

/**
 * Read coordinates from an OpenStreetMap link (…#map=17/29.61/52.54, ?mlat=…&mlon=…)
 * or a plain "lat, lon" pair. Returns null when nothing valid is found. No geocoding.
 */
export function parseOsmPoint(text: string): { lat: number; lon: number } | null {
  const value = text.trim();
  const valid = (lat: number, lon: number) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  const marker = value.match(/[?&]mlat=(-?\d+(?:\.\d+)?)&mlon=(-?\d+(?:\.\d+)?)/);
  if (marker && valid(Number(marker[1]), Number(marker[2]))) return { lat: Number(marker[1]), lon: Number(marker[2]) };
  const hash = value.match(/#map=\d+(?:\.\d+)?\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/);
  if (hash && valid(Number(hash[1]), Number(hash[2]))) return { lat: Number(hash[1]), lon: Number(hash[2]) };
  const pair = value.match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,،]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (pair && valid(Number(pair[1]), Number(pair[2]))) return { lat: Number(pair[1]), lon: Number(pair[2]) };
  return null;
}

export function locationFromInputs(address: string, osm: string): SiteLocationDraft | undefined {
  const label = address.trim().slice(0, 160);
  const point = osm.trim() ? parseOsmPoint(osm) : null;
  if (!label && !point) return undefined;
  return { label: label || (point ? `${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}` : ''), ...(point || {}) };
}

export function initialDraft(prompt = '', uiLanguage: 'en' | 'fa' = 'en'): BuilderDraft {
  return {
    prompt,
    language: uiLanguage === 'fa' ? 'fa' : 'auto',
    siteType: 'business',
    sections: [...DEFAULT_SECTIONS.business],
    pages: [...DEFAULT_PAGES.business],
    theme: 'nebula',
    fontStyle: 'theme',
  };
}

export function withSiteType(draft: BuilderDraft, siteType: SiteType): BuilderDraft {
  return { ...draft, siteType, sections: [...DEFAULT_SECTIONS[siteType]], pages: [...DEFAULT_PAGES[siteType]] };
}

export function toggleSection(sections: SectionKind[], kind: SectionKind): SectionKind[] {
  if (sections.includes(kind)) return sections.length > 1 ? sections.filter((s) => s !== kind) : sections;
  if (sections.length >= 10 && !kind.startsWith('hero')) return sections;
  // A hero (any variant) always goes first and replaces another hero variant; everything else is appended.
  return kind.startsWith('hero') ? [kind, ...sections.filter((s) => !s.startsWith('hero'))] : [...sections, kind];
}

export function moveSection(sections: SectionKind[], index: number, delta: -1 | 1): SectionKind[] {
  const target = index + delta;
  if (target < 0 || target >= sections.length) return sections;
  const next = sections.slice();
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function togglePage(pages: string[], page: string): string[] {
  const clean = page.trim().slice(0, 40);
  if (!clean) return pages;
  if (pages.includes(clean)) return pages.filter((p) => p !== clean);
  return pages.length >= 5 ? pages : [...pages, clean];
}

export function promptError(prompt: string): 'short' | null {
  return prompt.trim().length < 8 ? 'short' : null;
}

/** Job input for POST /v1/jobs (type website_build), matching backend websiteV2InputSchema. */
export function buildJobInput(draft: BuilderDraft) {
  return {
    prompt: draft.prompt.trim().slice(0, 4000),
    language: draft.language,
    brief: {
      siteType: draft.siteType,
      sections: draft.sections.slice(0, 10),
      ...(draft.pages.length ? { pages: draft.pages.slice(0, 5) } : {}),
      theme: draft.theme,
      ...(draft.fontStyle !== 'theme' ? { fontStyle: draft.fontStyle } : {}),
      ...(draft.location && draft.location.label ? { location: draft.location } : {}),
    },
  };
}

export interface PlanSection { id: string; kind: string; heading: string }
export interface PlanPage { id: string; title: string; path: string; sections: PlanSection[] }
export interface SitePlanView { siteName: string; tagline: string; language: 'en' | 'fa'; pages: PlanPage[]; theme?: string }

export interface EditableText { id: string; text: string; group: 'site' | 'page' | 'section'; pageId?: string }

/** Same list as backend textEdits.editableTexts: what the user can edit inline. */
export function editableTexts(plan: SitePlanView | null | undefined): EditableText[] {
  if (!plan) return [];
  const out: EditableText[] = [
    { id: 'siteName', text: plan.siteName, group: 'site' },
    { id: 'tagline', text: plan.tagline, group: 'site' },
  ];
  for (const page of plan.pages || []) {
    out.push({ id: `page:${page.id}`, text: page.title, group: 'page', pageId: page.id });
    for (const section of page.sections || []) out.push({ id: `section:${page.id}:${section.id}`, text: section.heading, group: 'section', pageId: page.id });
  }
  return out.filter((entry) => entry.text && entry.text.trim());
}

/** Changed entries as backend textEdits [{from, to}]. */
export function diffTexts(original: EditableText[], values: Record<string, string>): Array<{ from: string; to: string }> {
  const edits: Array<{ from: string; to: string }> = [];
  const seen = new Set<string>();
  for (const entry of original) {
    const next = (values[entry.id] ?? entry.text).trim();
    if (next && next !== entry.text && !seen.has(entry.text)) {
      edits.push({ from: entry.text, to: next.slice(0, 300) });
      seen.add(entry.text);
    }
  }
  return edits.slice(0, 30);
}

export type Device = 'desktop' | 'tablet' | 'phone';
export const DEVICE_WIDTH: Record<Device, number | null> = { desktop: null, tablet: 820, phone: 390 };

/** Download name of the exported source. */
export function zipName(siteName?: string): string {
  const slug = (siteName || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${slug || 'sina-website'}-source.zip`;
}

export function readPlan(metadata: Record<string, any> | undefined): SitePlanView | null {
  const plan = metadata?.plan;
  if (!plan || !Array.isArray(plan.pages)) return null;
  return plan as SitePlanView;
}
