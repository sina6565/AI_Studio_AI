import { buildWebsite, buildWebsiteWithPrompt, createWebsiteSpecFromPrompt, renderWebsiteHtml } from '../src/website/WebsiteBuilderService';

const validSpec = {
  name: 'SINA Studio',
  tagline: 'From an idea to a universe',
  description: 'A creative platform for ambitious digital work.',
  kind: 'business' as const,
  palette: 'midnight' as const,
  language: 'en' as const,
  contactEmail: 'hello@sina.example',
};

describe('local website builder', () => {
  it('builds a responsive standalone HTML artifact and metadata', () => {
    const result = buildWebsite(validSpec);
    const html = Buffer.from(result.url.split(',')[1], 'base64').toString('utf8');

    expect(result.format).toBe('text/html');
    expect(result.metadata.filename).toBe('sina-studio.html');
    expect(result.metadata.generator).toBe('sina-local-website-builder');
    expect(result.metadata.hostedPublishing).toBe(false);
    expect(result.size).toBe(Buffer.byteLength(html, 'utf8'));
    expect(html).toContain('name="viewport"');
    expect(html).toContain('grid-template-columns:repeat(3');
    expect(html).toContain('mailto:hello@sina.example');
  });

  it('escapes user text before writing it into HTML', () => {
    const html = renderWebsiteHtml({
      ...validSpec,
      name: '<script>alert(1)</script>',
      tagline: '<img src=x onerror=alert(1)>',
      description: 'Safe & sound',
    });

    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('Safe &amp; sound');
    expect(html).not.toContain('<script>alert(1)</script>');
  });

  it('supports Persian right-to-left output', () => {
    const html = renderWebsiteHtml({ ...validSpec, language: 'fa' });
    expect(html).toContain('<html lang="fa" dir="rtl">');
    expect(html).toContain('ارتباط');
  });

  it('rejects invalid emails and unknown fields', () => {
    expect(() => buildWebsite({ ...validSpec, contactEmail: 'not-an-email' })).toThrow();
    expect(() => buildWebsite({ ...validSpec, executable: 'alert(1)' })).toThrow();
  });

  it('turns a single Persian prompt into a valid RTL website brief', () => {
    const spec = createWebsiteSpecFromPrompt({ prompt: 'یک وب‌سایت برای فروشگاه صنایع دستی بساز' });
    expect(spec.language).toBe('fa');
    expect(spec.kind).toBe('product');
    expect(spec.features?.length).toBeGreaterThanOrEqual(3);
    const html = renderWebsiteHtml(spec);
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('فروشگاه');
  });

  it('uses a configured text generator for a prompt-first website and validates its JSON', async () => {
    const generatedSpec = {
      name: 'Ceramic House',
      tagline: 'Objects made with care',
      description: 'A studio for handmade ceramics.',
      kind: 'business',
      palette: 'ocean',
      language: 'en',
      features: [
        { title: 'Studio', description: 'Meet the makers.' },
        { title: 'Collections', description: 'Explore handmade pieces.' },
        { title: 'Workshops', description: 'Learn the craft.' },
      ],
    };
    const result = await buildWebsiteWithPrompt(
      { prompt: 'Build a website for a handmade ceramics studio' },
      async () => JSON.stringify(generatedSpec),
    );
    expect(result.metadata.buildMode).toBe('ai-text-provider');
    expect(result.metadata.aiCopyGeneration).toBe(true);
    expect(result.metadata.html).toContain('Ceramic House');
  });

  it('falls back safely when the text generator returns invalid website JSON', async () => {
    const result = await buildWebsiteWithPrompt(
      { prompt: 'Create a website for a neighborhood bakery' },
      async () => '<script>alert(1)</script>',
    );
    expect(result.metadata.buildMode).toBe('local-prompt-interpreter');
    expect(result.metadata.html).not.toContain('<script>alert(1)</script>');
  });
});
