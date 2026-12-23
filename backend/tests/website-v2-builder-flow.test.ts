import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.WEBSITE_ARTIFACT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wb2-flow-'));

jest.mock('../src/database/models', () => ({
  Job: { findById: jest.fn(), create: jest.fn() },
  Project: { findOne: jest.fn(), updateOne: jest.fn() },
  User: { findById: jest.fn(), findOne: jest.fn() },
}));

jest.mock('../src/jobs/JobQueueProcessor', () => ({
  __esModule: true,
  default: {
    enqueueJob: jest.fn(async () => undefined),
    removeJob: jest.fn(async () => undefined),
    getStats: jest.fn(async () => ({ waiting: 0, active: 0, completed: 0, failed: 0 })),
    close: jest.fn(async () => undefined),
  },
}));

import request from 'supertest';
import { createApp } from '../src/app';
import { Job } from '../src/database/models';
import { generateToken } from '../src/api/middleware/auth';
import { sitePlanSchema, websiteV2InputSchema } from '../src/website/v2/types';
import { WebsiteV2Service, applyBrief, renderAppTsx, renderSiteConfig } from '../src/website/v2/WebsiteV2Service';
import { editPrompt, pagePrompt, planPrompt } from '../src/website/v2/prompts';
import { renderDesignSystemCss, renderShellFiles, fontStack } from '../src/website/v2/design';
import { applyTextEdits, editableTexts, replaceVisibleText } from '../src/website/v2/textEdits';
import { SECTION_KINDS, WEBSITE_THEMES, sectionRecipe, isDarkBackground, onColor } from '../src/website/v2/themes';
import { staticCheck } from '../src/website/v2/pathSafety';
import { SandboxBuilder, isTemplateInstalled } from '../src/website/v2/SandboxBuilder';
import { runWebsiteV2Job } from '../src/website/v2/runner';
import { Router } from '../src/routing/Router';
import { verifyPreviewToken } from '../src/website/v2/artifacts';
import { createMockLlm, validPlan, pageTsx } from './helpers/websiteV2Fixtures';

const mockJob = Job as unknown as { findById: jest.Mock; create: jest.Mock };
const noopReport = async () => undefined;
const describeBuild = isTemplateInstalled() ? describe : describe.skip;

function tmpOut(): string {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wb2-flow-out-')), 'dist');
}

describe('Website builder flow — input contract', () => {
  it('accepts a structured brief from the step-by-step builder', () => {
    const parsed = websiteV2InputSchema.parse({
      prompt: 'A site for a Tehran coffee roastery',
      language: 'fa',
      brief: { siteType: 'business', sections: ['hero', 'features', 'pricing', 'contact'], pages: ['Menu', 'About'], theme: 'nebula', fontStyle: 'serif' },
    });
    expect(parsed.brief?.sections).toEqual(['hero', 'features', 'pricing', 'contact']);
  });

  it('rejects unknown themes, section kinds and stray edit fields', () => {
    expect(websiteV2InputSchema.safeParse({ prompt: 'A site for my bakery', brief: { theme: 'neon-pink' } }).success).toBe(false);
    expect(websiteV2InputSchema.safeParse({ prompt: 'A site for my bakery', brief: { sections: ['carousel3d'] } }).success).toBe(false);
    expect(websiteV2InputSchema.safeParse({ prompt: 'A site for my bakery', textEdits: [{ from: 'a', to: 'b' }] }).success).toBe(false);
    expect(websiteV2InputSchema.safeParse({ prompt: 'A site for my bakery', brief: { extra: 1 } }).success).toBe(false);
  });

  it('allows an edit with only text edits, or an instruction scoped to a section', () => {
    expect(websiteV2InputSchema.safeParse({ prompt: 'A site for my bakery', editOf: 'j1', textEdits: [{ from: 'Old', to: 'New' }] }).success).toBe(true);
    expect(websiteV2InputSchema.safeParse({ prompt: 'A site for my bakery', editOf: 'j1', instruction: 'Fresher copy', focus: { pageId: 'home', sectionId: 'hero' } }).success).toBe(true);
    expect(websiteV2InputSchema.safeParse({ prompt: 'A site for my bakery', editOf: 'j1' }).success).toBe(false);
  });
});

describe('Website builder flow — themes, recipes and prompts', () => {
  it('every theme has a valid palette and a readable button colour', () => {
    for (const theme of Object.values(WEBSITE_THEMES)) {
      expect(sitePlanSchema.shape ? true : true).toBe(true);
      for (const value of Object.values(theme.palette)) expect(value).toMatch(/^#[0-9a-f]{6}$/i);
      expect(['#111111', '#ffffff']).toContain(onColor(theme.palette.primary));
    }
    expect(isDarkBackground(WEBSITE_THEMES.nebula.palette.background)).toBe(true);
    expect(isDarkBackground(WEBSITE_THEMES.minimal.palette.background)).toBe(false);
  });

  it('has a recipe for every pickable section kind and common aliases', () => {
    for (const kind of SECTION_KINDS) expect(sectionRecipe(kind)).toBeTruthy();
    expect(sectionRecipe('Reviews')).toBe(sectionRecipe('testimonials'));
    expect(sectionRecipe('unknown-kind')).toBeUndefined();
  });

  it('puts the brief into the planner prompt', () => {
    const { prompt } = planPrompt('A site for a coffee roastery', 'en', { sections: ['hero', 'pricing'], pages: ['Shop'], theme: 'sunset', siteType: 'business' });
    expect(prompt).toContain('exactly these sections, in this order');
    expect(prompt).toContain('hero, pricing');
    expect(prompt).toContain('Shop');
    expect(prompt).toContain(WEBSITE_THEMES.sunset.mood);
    expect(planPrompt('x site please', 'en').prompt).not.toContain('step-by-step builder');
  });

  it('applies the chosen theme over the model palette', () => {
    const plan = sitePlanSchema.parse(validPlan);
    const themed = applyBrief(plan, { theme: 'forest', fontStyle: 'mono' });
    expect(themed.palette).toEqual(WEBSITE_THEMES.forest.palette);
    expect(themed.fontStyle).toBe('mono');
    expect(themed.theme).toBe('forest');
    expect(applyBrief(plan, undefined)).toBe(plan);
  });

  it('gives page prompts section recipes and the Placeholder component', () => {
    const plan = sitePlanSchema.parse(validPlan);
    const { prompt } = pagePrompt(plan, plan.pages[0], 'A bakery');
    expect(prompt).toContain('../components/Placeholder');
    expect(prompt).toContain('Section recipes');
  });

  it('scopes a section regeneration to one page file', () => {
    const plan = sitePlanSchema.parse(validPlan);
    const files = { 'src/App.tsx': renderAppTsx(plan), 'src/siteConfig.ts': renderSiteConfig(plan), 'src/pages/HomePage.tsx': 'HOME', 'src/pages/MenuPage.tsx': 'MENU' };
    const section = plan.pages[1].sections[0];
    const { prompt } = editPrompt(plan, files, 'Make it more exciting', { pageId: plan.pages[1].id, sectionId: section.id });
    expect(prompt).toContain(`change ONLY the section "${section.id}"`);
    expect(prompt).toContain('--- src/pages/MenuPage.tsx ---');
    expect(prompt).not.toContain('--- src/pages/HomePage.tsx ---');
  });
});

describe('Website builder flow — deterministic design system', () => {
  it('produces RTL-safe CSS with the full class vocabulary and no remote URLs', () => {
    const plan = { ...sitePlanSchema.parse(validPlan), language: 'fa' as const, theme: 'nebula' };
    const css = renderDesignSystemCss(plan);
    for (const name of ['.hero-title', '.btn-primary', '.grid-3', '.card', '.faq-item', '.price', '.testimonial', '.site-nav.open', '.ph', '.split', '.steps']) {
      expect(css).toContain(name);
    }
    expect(css).not.toMatch(/margin-left|margin-right|padding-left|padding-right|text-align:left|text-align:right/);
    expect(css).not.toMatch(/url\(/);
    expect(fontStack(plan)).toContain('Vazirmatn');
    expect(staticCheck(renderShellFiles(plan))).toEqual([]);
  });
});

describe('Website builder flow — inline text edits', () => {
  it('replaces JSX text and string literals but not class names or imports', () => {
    const source = "import { site } from '../siteConfig';\nconst items = ['Fresh bread daily'];\nexport default function P() { return <h1 className=\"hero\">Fresh bread daily</h1>; }";
    const result = replaceVisibleText(source, 'Fresh bread daily', 'Warm <bread> {daily}');
    expect(result.count).toBe(2);
    expect(result.source).toContain("'Warm <bread> {daily}'");
    expect(result.source).toContain('>Warm &lt;bread&gt; &#123;daily&#125;<');
    expect(result.source).toContain('className="hero"');
    const cls = replaceVisibleText('<div className="hero">hero</div>', 'hero', 'Hi');
    expect(cls.source).toBe('<div className="hero">Hi</div>');
  });

  it('updates the plan and reports texts that were not found', () => {
    const plan = sitePlanSchema.parse(validPlan);
    const files = { 'src/pages/HomePage.tsx': pageTsx('HomePage', plan.pages[0].sections[0].heading) };
    const result = applyTextEdits(plan, files, [{ from: plan.siteName, to: 'Nova Patisserie' }, { from: 'not on the page', to: 'x' }]);
    expect(result.plan.siteName).toBe('Nova Patisserie');
    expect(result.missing).toEqual(['not on the page']);
    expect(editableTexts(result.plan)[0]).toEqual({ id: 'siteName', text: 'Nova Patisserie' });
  });
});

describeBuild('Website builder flow — builds (real sandbox, mocked model)', () => {
  jest.setTimeout(120000);

  it('builds a themed site with the deterministic shell and a Placeholder-using page', async () => {
    const { generate } = createMockLlm();
    const service = new WebsiteV2Service(generate, new SandboxBuilder(), { providerRetryDelayMs: 0 });
    const outDir = tmpOut();
    const result = await service.create('A website for Nova Bakery with a menu page', 'en', outDir, noopReport, { theme: 'sunset' });
    expect(result.plan.palette).toEqual(WEBSITE_THEMES.sunset.palette);
    expect(result.files['src/styles.css']).toContain(WEBSITE_THEMES.sunset.palette.primary);
    expect(fs.existsSync(path.join(outDir, 'index.html'))).toBe(true);
  });

  it('applies inline text edits without any model call through the runner', async () => {
    const { generate } = createMockLlm();
    const service = new WebsiteV2Service(generate, new SandboxBuilder(), { providerRetryDelayMs: 0 });
    const parent = await service.create('A website for Nova Bakery with a menu page', 'en', tmpOut(), noopReport);
    const calls = generate.mock.calls.length;
    const output = await runWebsiteV2Job({
      jobId: 'job-text-1', userId: 'u1',
      input: { prompt: 'A website for Nova Bakery', editOf: 'parent-1', textEdits: [{ from: 'MenuPage heading', to: 'Seasonal treats' }] },
      providers: [], router: new Router(), report: noopReport,
      loadJob: async () => ({ userId: 'u1', status: 'completed', output: { metadata: { engine: 'website-builder-v2', plan: parent.plan, files: parent.files, prompt: 'A website for Nova Bakery' } } }),
    });
    expect(generate.mock.calls.length).toBe(calls);
    expect(output.metadata.editKind).toBe('text');
    expect(output.metadata.llmCalls).toBe(0);
    expect(output.metadata.files['src/pages/MenuPage.tsx']).toContain('Seasonal treats');
    expect(output.metadata.changedFiles).toEqual(['src/pages/MenuPage.tsx']);
  });

  it('gives an old site the Placeholder component when a section is regenerated', async () => {
    const plan = sitePlanSchema.parse(validPlan);
    const { generate } = createMockLlm({
      editResponse: { files: [{ path: 'src/pages/MenuPage.tsx', content: "import Placeholder from '../components/Placeholder';\nexport default function MenuPage() { return <section className=\"section\"><h2>New menu</h2><Placeholder kind=\"gallery\" label=\"Bread\" /></section>; }\n" }] },
    });
    const service = new WebsiteV2Service(generate, new SandboxBuilder(), { providerRetryDelayMs: 0 });
    const shell = renderShellFiles(plan);
    const parentFiles = {
      'src/App.tsx': renderAppTsx(plan), 'src/siteConfig.ts': renderSiteConfig(plan),
      'src/styles.css': shell['src/styles.css'], 'src/components/Layout.tsx': shell['src/components/Layout.tsx'],
      'src/pages/HomePage.tsx': pageTsx('HomePage', 'Home'), 'src/pages/MenuPage.tsx': pageTsx('MenuPage', 'Menu'),
    };
    const result = await service.edit({ plan, files: parentFiles }, 'Fresh menu section', tmpOut(), noopReport, { pageId: plan.pages[1].id, sectionId: plan.pages[1].sections[0].id });
    expect(result.build.ok).toBe(true);
    expect(result.changedFiles).toEqual(['src/components/Icon.tsx', 'src/components/MapEmbed.tsx', 'src/components/Placeholder.tsx', 'src/pages/MenuPage.tsx']);
  });
});

describe('Website builder flow — HTTP routes', () => {
  const app = createApp();
  const auth = 'Bearer ' + generateToken('u1', 'u1@test.dev', 'user');
  const job = (userId = 'u1') => ({
    _id: 'job-share-1', userId, status: 'completed', input: { prompt: 'A website for Nova Bakery' }, metadata: {},
    output: { metadata: { engine: 'website-builder-v2', prompt: 'A website for Nova Bakery', language: 'en', plan: sitePlanSchema.parse(validPlan), files: { 'src/App.tsx': 'x' } } },
  });

  beforeEach(() => jest.clearAllMocks());

  it('lists builder options publicly', async () => {
    const response = await request(app).get('/api/v1/website/options');
    expect(response.status).toBe(200);
    expect(response.body.data.themes.map((t: any) => t.id)).toEqual(Object.keys(WEBSITE_THEMES));
    expect(response.body.data.sections).toContain('pricing');
  });

  it('creates a long-lived share link for the owner only', async () => {
    mockJob.findById.mockResolvedValue(job('someone-else'));
    expect((await request(app).post('/api/v1/website/job-share-1/share').set('Authorization', auth)).status).toBe(403);
    mockJob.findById.mockResolvedValue(job());
    const response = await request(app).post('/api/v1/website/job-share-1/share').set('Authorization', auth);
    expect(response.status).toBe(200);
    expect(response.body.data.expiresInSeconds).toBe(30 * 24 * 3600);
    const token = String(response.body.data.url).split('/').filter(Boolean).pop()!;
    expect(verifyPreviewToken(token, 'job-share-1')).toBe(true);
  });

  it('queues text edits and section regenerations, rejecting unknown pages', async () => {
    mockJob.findById.mockResolvedValue(job());
    mockJob.create.mockImplementation(async (doc: any) => ({ ...doc, id: doc._id, createdAt: new Date(), save: jest.fn() }));
    const text = await request(app).post('/api/v1/website/job-share-1/edit').set('Authorization', auth).send({ textEdits: [{ from: 'Nova', to: 'Luna' }] });
    expect(text.status).toBe(201);
    expect(mockJob.create).toHaveBeenLastCalledWith(expect.objectContaining({ input: expect.objectContaining({ editOf: 'job-share-1', textEdits: [{ from: 'Nova', to: 'Luna' }] }) }));
    const section = await request(app).post('/api/v1/website/job-share-1/edit').set('Authorization', auth).send({ instruction: 'Fresher copy', focus: { pageId: 'home', sectionId: 'hero' } });
    expect(section.status).toBe(201);
    const bad = await request(app).post('/api/v1/website/job-share-1/edit').set('Authorization', auth).send({ instruction: 'Fresher copy', focus: { pageId: 'nope' } });
    expect(bad.status).toBe(400);
    const empty = await request(app).post('/api/v1/website/job-share-1/edit').set('Authorization', auth).send({});
    expect(empty.status).toBe(400);
  });
});
