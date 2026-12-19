import { describe, expect, it } from 'vitest';
import en from '../../i18n/locales/en.json';
import fa from '../../i18n/locales/fa.json';
import {
  BUILDER_STEPS, DEFAULT_SECTIONS, LOCAL_THEMES, SECTION_KINDS, SITE_TYPES, buildJobInput, diffTexts, editableTexts, initialDraft,
  moveSection, promptError, readPlan, toggleSection, togglePage, withSiteType, zipName,
} from './builderModel';

const plan = {
  siteName: 'Noor Café', tagline: 'Brunch above Shiraz', language: 'en' as const,
  pages: [
    { id: 'home', title: 'Home', path: '/', sections: [{ id: 'hero', kind: 'hero', heading: 'Brunch with a view' }, { id: 'menu', kind: 'menu', heading: 'Our menu' }] },
    { id: 'contact', title: 'Contact', path: '/contact', sections: [{ id: 'form', kind: 'contact', heading: 'Book a table' }] },
  ],
};

describe('website builder model', () => {
  it('has six steps matching the WEB world and labels for each in both languages', () => {
    expect(BUILDER_STEPS).toHaveLength(6);
    for (const step of BUILDER_STEPS) {
      expect((en as any).builder.steps[step]).toBeTruthy();
      expect((fa as any).builder.steps[step]).toBeTruthy();
    }
  });

  it('has copy for every site type, section kind and theme', () => {
    for (const type of SITE_TYPES) expect((en as any).builder.siteTypes[type]).toBeTruthy();
    for (const kind of SECTION_KINDS) expect((fa as any).builder.sections[kind].name).toBeTruthy();
    for (const theme of LOCAL_THEMES) expect((en as any).builder.themes[theme.id].name).toBeTruthy();
  });

  it('builds a brief the backend accepts', () => {
    const draft = { ...withSiteType(initialDraft('A rooftop café in Shiraz', 'fa'), 'restaurant'), theme: 'sunset' };
    expect(buildJobInput(draft)).toEqual({
      prompt: 'A rooftop café in Shiraz', language: 'fa',
      brief: { siteType: 'restaurant', sections: DEFAULT_SECTIONS.restaurant, pages: ['menu', 'contact'], theme: 'sunset' },
    });
    expect(buildJobInput({ ...draft, pages: [], fontStyle: 'mono' }).brief).toEqual({ siteType: 'restaurant', sections: DEFAULT_SECTIONS.restaurant, theme: 'sunset', fontStyle: 'mono' });
    expect(initialDraft('', 'en').language).toBe('auto');
  });

  it('edits section order and pages within limits', () => {
    expect(toggleSection(['features'], 'hero')).toEqual(['hero', 'features']);
    expect(toggleSection(['hero'], 'hero')).toEqual(['hero']);
    expect(toggleSection(['hero', 'faq'], 'hero-image')).toEqual(['hero-image', 'faq']);
    expect(toggleSection(['hero', 'faq'], 'faq')).toEqual(['hero']);
    expect(moveSection(['hero', 'faq', 'cta'], 2, -1)).toEqual(['hero', 'cta', 'faq']);
    expect(moveSection(['hero'], 0, -1)).toEqual(['hero']);
    expect(togglePage(['a', 'b', 'c', 'd', 'e'], 'f')).toHaveLength(5);
    expect(togglePage(['menu'], 'menu')).toEqual([]);
    expect(togglePage([], '   ')).toEqual([]);
  });

  it('lists editable texts and turns changes into text edits', () => {
    const texts = editableTexts(plan);
    expect(texts.map((x) => x.id)).toEqual(['siteName', 'tagline', 'page:home', 'section:home:hero', 'section:home:menu', 'page:contact', 'section:contact:form']);
    expect(diffTexts(texts, { siteName: 'Noor Rooftop', 'section:home:menu': ' Our menu ' })).toEqual([{ from: 'Noor Café', to: 'Noor Rooftop' }]);
    expect(editableTexts(null)).toEqual([]);
  });

  it('validates prompts, reads plans and names downloads', () => {
    expect(promptError('short')).toBe('short');
    expect(promptError('A long enough idea')).toBeNull();
    expect(readPlan({ plan })).toBe(plan);
    expect(readPlan({ plan: { siteName: 'x' } })).toBeNull();
    expect(zipName('Noor Café')).toBe('noor-cafe-source.zip');
    expect(zipName('کافه نور')).toBe('sina-website-source.zip');
  });
});

describe('map location (OpenStreetMap link, no geocoding)', () => {
  it('reads coordinates from OSM links and "lat, lon" pairs', async () => {
    const { parseOsmPoint, locationFromInputs } = await import('./builderModel');
    expect(parseOsmPoint('https://www.openstreetmap.org/#map=17/29.61070/52.54250')).toEqual({ lat: 29.6107, lon: 52.5425 });
    expect(parseOsmPoint('https://www.openstreetmap.org/?mlat=35.7&mlon=51.4#map=16/35.7/51.4')).toEqual({ lat: 35.7, lon: 51.4 });
    expect(parseOsmPoint('35.6892, 51.3890')).toEqual({ lat: 35.6892, lon: 51.389 });
    expect(parseOsmPoint('not a link')).toBeNull();
    expect(parseOsmPoint('#map=5/120/10')).toBeNull();
    expect(locationFromInputs('', '')).toBeUndefined();
    expect(locationFromInputs('Zand St, Shiraz', '')).toEqual({ label: 'Zand St, Shiraz' });
    expect(locationFromInputs('Zand St', '29.6, 52.5')).toEqual({ label: 'Zand St', lat: 29.6, lon: 52.5 });
  });

  it('sends the location in the brief only when set', async () => {
    const { buildJobInput, initialDraft } = await import('./builderModel');
    const draft = { ...initialDraft('A rooftop cafe in Shiraz'), location: { label: 'Zand St', lat: 29.6, lon: 52.5 } };
    expect(buildJobInput(draft).brief).toMatchObject({ location: { label: 'Zand St', lat: 29.6, lon: 52.5 } });
    expect('location' in buildJobInput(initialDraft('A rooftop cafe in Shiraz')).brief).toBe(false);
  });

  it('offers the new themes and section kinds with labels in both languages', async () => {
    const { LOCAL_THEMES, SECTION_KINDS } = await import('./builderModel');
    const en = (await import('../../i18n/locales/en.json')).default as any;
    const fa = (await import('../../i18n/locales/fa.json')).default as any;
    expect(LOCAL_THEMES.map((theme) => theme.id)).toEqual(expect.arrayContaining(['glass', 'editorial', 'startup', 'luxury', 'persian-minimal', 'pastel', 'noir']));
    for (const theme of LOCAL_THEMES) {
      expect(en.builder.themes[theme.id]?.name).toBeTruthy();
      expect(fa.builder.themes[theme.id]?.name).toBeTruthy();
    }
    for (const kind of SECTION_KINDS) {
      expect(en.builder.sections[kind]?.name).toBeTruthy();
      expect(fa.builder.sections[kind]?.name).toBeTruthy();
    }
  });
});
