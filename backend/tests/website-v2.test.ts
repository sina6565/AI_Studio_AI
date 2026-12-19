import fs from 'fs';
import os from 'os';
import path from 'path';
import { sitePlanSchema, WebsiteBuildError } from '../src/website/v2/types';
import { sanitizeGeneratedFiles, staticCheck, validateGeneratedPath, resolveInside } from '../src/website/v2/pathSafety';
import { extractJson } from '../src/website/v2/llmJson';
import { SandboxBuilder, isTemplateInstalled, resolveTemplateDir } from '../src/website/v2/SandboxBuilder';
import { WebsiteV2Service, detectLanguage, normalizePlanCandidate, renderAppTsx } from '../src/website/v2/WebsiteV2Service';
import { createZip, crc32 } from '../src/website/v2/zip';
import { createMockLlm, validPlan, layoutTsx, stylesCss, pageTsx } from './helpers/websiteV2Fixtures';

const noopReport = async () => undefined;
const templateReady = isTemplateInstalled();
const describeBuild = templateReady ? describe : describe.skip;
if (!templateReady) {
  // eslint-disable-next-line no-console
  console.warn('[website-v2.test] backend/website-template is not installed; sandbox build tests are skipped. Run: npm ci --prefix website-template');
}

function tmpOut(): string {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wb2-test-')), 'dist');
}

describe('Website Builder v2 — plan validation', () => {
  it('accepts a valid plan', () => {
    expect(sitePlanSchema.parse(validPlan).pages).toHaveLength(2);
  });

  it('rejects duplicate paths, a non-root first page and bad colours', () => {
    const bad = {
      ...validPlan,
      palette: { ...validPlan.palette, primary: 'orange' },
      pages: [{ ...validPlan.pages[1] }, { ...validPlan.pages[1], id: 'other' }],
    };
    const result = sitePlanSchema.safeParse(bad);
    expect(result.success).toBe(false);
    const messages = result.success ? [] : result.error.issues.map((issue) => issue.message);
    expect(messages).toEqual(expect.arrayContaining(['duplicate page path', 'the first page must be the home page "/"', 'must be a #rrggbb colour']));
  });

  it('normalises sloppy model output into a valid plan', () => {
    const sloppy = {
      plan: {
        name: 'کافه نور',
        tagline: 'قهوه تازه',
        palette: { primary: '#abc', accent: 'red' },
        pages: [
          { title: 'خانه', sections: [{ title: 'معرفی', content: 'سلام' }] },
          { id: 'About Us', title: 'درباره', path: 'about', sections: [{ heading: 'ما' }] },
        ],
      },
    };
    const plan = sitePlanSchema.parse(normalizePlanCandidate(sloppy, 'fa'));
    expect(plan.language).toBe('fa');
    expect(plan.pages[0]).toMatchObject({ id: 'home', path: '/' });
    expect(plan.pages[1]).toMatchObject({ id: 'about-us', path: '/about-us' });
    expect(plan.palette.primary).toBe('#aabbcc');
    expect(plan.palette.accent).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('detects Persian prompts and honours an explicit language', () => {
    expect(detectLanguage('یک سایت برای کافه بساز')).toBe('fa');
    expect(detectLanguage('a site for my cafe')).toBe('en');
    expect(detectLanguage('یک سایت', 'en')).toBe('en');
  });

  it('retries the planner once with validation errors, then succeeds', async () => {
    const generate = jest.fn()
      .mockResolvedValueOnce(JSON.stringify({ siteName: 'X' }))
      .mockResolvedValueOnce(JSON.stringify(validPlan));
    const service = new WebsiteV2Service(generate, new SandboxBuilder(), { providerRetryDelayMs: 0 });
    const plan = await service.plan('a bakery website please', 'en');
    expect(plan.siteName).toBe('Nova Bakery');
    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[1][0].prompt).toContain('failed validation');
  });

  it('fails honestly when the plan stays invalid', async () => {
    const generate = jest.fn().mockResolvedValue(JSON.stringify({ siteName: 'X' }));
    const service = new WebsiteV2Service(generate, new SandboxBuilder(), { providerRetryDelayMs: 0 });
    await expect(service.plan('a bakery website please', 'en')).rejects.toMatchObject({ code: 'WEBSITE_PLAN_INVALID', retryable: false });
  });

  it('extracts JSON from fenced or chatty responses', () => {
    expect(extractJson('<think>hmm</think>Sure!\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Result: {"files":[{"path":"src/a.ts","content":"const s = \\"}\\";"}]} done')).toEqual({ files: [{ path: 'src/a.ts', content: 'const s = "}";' }] });
    expect(() => extractJson('no json here')).toThrow();
  });
});

describe('Website Builder v2 — path and content safety', () => {
  it.each([
    ['../etc/passwd'],
    ['src/../../secrets.ts'],
    ['/etc/passwd'],
    ['C:/x.ts'],
    ['src\\pages\\a.tsx'],
    ['src/main.tsx'],
    ['src/global.d.ts'],
    ['package.json'],
    ['node_modules/react/index.js'],
    ['src/pages/a.js'],
    ['src/a.tsx\0.css'],
    ['index.html'],
  ])('rejects %s', (bad) => {
    expect(() => validateGeneratedPath(bad)).toThrow();
  });

  it('accepts allow-listed paths', () => {
    expect(validateGeneratedPath('./src/pages/HomePage.tsx')).toBe('src/pages/HomePage.tsx');
    expect(validateGeneratedPath('styles/theme.css')).toBe('styles/theme.css');
  });

  it('keeps resolved paths inside the sandbox root', () => {
    expect(() => resolveInside('/tmp/root', '../x')).toThrow();
    expect(resolveInside('/tmp/root', 'src/a.ts')).toBe(path.resolve('/tmp/root/src/a.ts'));
  });

  it('reports rejected entries without writing them', () => {
    const { files, rejected } = sanitizeGeneratedFiles([
      { path: 'src/App.tsx', content: 'x' },
      { path: '../../evil.ts', content: 'x' },
      { path: 'src/a.tsx', content: 42 },
    ]);
    expect(Object.keys(files)).toEqual(['src/App.tsx']);
    expect(rejected).toHaveLength(2);
  });

  it('enforces size limits', () => {
    const huge = 'x'.repeat(81 * 1024);
    expect(sanitizeGeneratedFiles([{ path: 'src/a.ts', content: huge }]).rejected[0]).toContain('larger than');
  });

  it('flags network access, foreign imports, escapes and remote assets', () => {
    const problems = staticCheck({
      'src/a.tsx': "import axios from 'axios';\nimport x from '../../server/config';\nfetch('/x');\nlocalStorage.setItem('a','b');\nconst i = <img src=\"https://evil.test/t.png\" />;",
      'src/b.css': "@import url('https://fonts.googleapis.com/css');\nbody { background: url(https://evil.test/x.png); }",
      'src/ok.tsx': "import { Link } from 'react-router-dom';\nimport './ok.css';",
    });
    const joined = problems.join('\n');
    expect(joined).toContain('import "axios" is not allowed');
    expect(joined).toContain('leaves the project source');
    expect(joined).toContain('fetch');
    expect(joined).toContain('browser storage');
    expect(joined).toContain('remote src URLs');
    expect(joined).toContain('CSS @import');
    expect(joined).toContain('CSS url(');
    expect(joined).not.toContain('src/ok.tsx');
  });
});

describe('Website Builder v2 — zip export', () => {
  it('writes a valid zip structure', () => {
    expect(crc32(Buffer.from('hello'))).toBe(0x3610a686);
    const zip = createZip([{ path: 'a/b.txt', content: 'hello' }]);
    expect(zip.readUInt32LE(0)).toBe(0x04034b50);
    expect(zip.readUInt32LE(zip.length - 22)).toBe(0x06054b50);
    expect(zip.readUInt16LE(zip.length - 22 + 10)).toBe(1);
  });
});

describeBuild('Website Builder v2 — sandbox build, verify and repair (mocked provider)', () => {
  jest.setTimeout(120000);

  it('builds a multi-page React + TS site end to end', async () => {
    const { generate, calls } = createMockLlm();
    const service = new WebsiteV2Service(generate, new SandboxBuilder(), { providerRetryDelayMs: 0 });
    const outDir = tmpOut();
    const stages: string[] = [];
    const result = await service.create('A website for Nova Bakery with a menu page', 'en', outDir, async (_p, stage) => { stages.push(stage); });

    // Styles, Layout and Placeholder come from the built-in design system: only plan + pages hit the model.
    expect(calls).toEqual(['plan', 'page:HomePage', 'page:MenuPage']);
    expect(result.build.ok).toBe(true);
    expect(result.repairs).toHaveLength(0);
    expect(Object.keys(result.files).sort()).toEqual([
      'src/App.tsx', 'src/components/Icon.tsx', 'src/components/Layout.tsx', 'src/components/MapEmbed.tsx', 'src/components/Placeholder.tsx', 'src/pages/HomePage.tsx', 'src/pages/MenuPage.tsx', 'src/siteConfig.ts', 'src/styles.css',
    ]);
    const html = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
    expect(html).toContain('<html lang="en" dir="ltr">');
    expect(html).toContain('<script defer src="./assets/app.js"></script>');
    expect(html).toContain('./assets/app.css');
    const js = fs.readFileSync(path.join(outDir, 'assets', 'app.js'), 'utf8');
    expect(js).toContain('Nova Bakery');
    expect(js).toContain('MenuPage heading');
    expect(stages).toEqual(expect.arrayContaining(['planning', 'planned', 'designing', 'generating_page', 'building']));
    // The sandbox must not delete the shared template node_modules.
    expect(isTemplateInstalled()).toBe(true);
  });

  it('still supports the model-written shell (WEBSITE_V2_SHELL=llm)', async () => {
    const { generate, calls } = createMockLlm();
    const service = new WebsiteV2Service(generate, new SandboxBuilder(), { providerRetryDelayMs: 0, shell: 'llm' });
    const result = await service.create('A website for Nova Bakery with a menu page', 'en', tmpOut(), noopReport);
    expect(calls).toEqual(['plan', 'styles', 'layout', 'page:HomePage', 'page:MenuPage']);
    expect(result.files['src/styles.css']).toBe(stylesCss);
    expect(result.files['src/components/Placeholder.tsx']).toContain('export default function Placeholder');
  });

  it('repairs a TypeScript error after one iteration', async () => {
    const { generate, calls } = createMockLlm({ brokenPage: 'MenuPage', repair: 'fix' });
    const service = new WebsiteV2Service(generate, new SandboxBuilder(), { providerRetryDelayMs: 0 });
    const outDir = tmpOut();
    const result = await service.create('A website for Nova Bakery with a menu page', 'en', outDir, noopReport);

    expect(calls.filter((call) => call === 'repair')).toHaveLength(1);
    expect(result.repairs).toHaveLength(1);
    expect(result.repairs[0].stage).toBe('typecheck');
    expect(result.repairs[0].errorsSample.join(' ')).toContain('missingHeading');
    expect(result.repairs[0].changedFiles).toEqual(['src/pages/MenuPage.tsx']);
    expect(fs.readFileSync(path.join(outDir, 'assets', 'app.js'), 'utf8')).toContain('Repaired MenuPage');
    // The repair prompt carries the real compiler error and the broken file.
    const repairCall = generate.mock.calls.find(([request]) => request.system.includes('You fix build errors'));
    expect(repairCall?.[0].prompt).toContain('missingHeading');
    expect(repairCall?.[0].prompt).toContain('--- src/pages/MenuPage.tsx ---');
  });

  it('fails honestly after the maximum number of repairs', async () => {
    const { generate, calls } = createMockLlm({ brokenPage: 'MenuPage', repair: 'still-broken' });
    const service = new WebsiteV2Service(generate, new SandboxBuilder(), { providerRetryDelayMs: 0, maxRepairs: 3 });
    const outDir = tmpOut();
    let caught: unknown;
    try {
      await service.create('A website for Nova Bakery with a menu page', 'en', outDir, noopReport);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(WebsiteBuildError);
    expect((caught as WebsiteBuildError).code).toBe('WEBSITE_BUILD_FAILED');
    expect((caught as WebsiteBuildError).retryable).toBe(false);
    expect((caught as WebsiteBuildError).message).toContain('after 3 repair attempt');
    expect((caught as WebsiteBuildError).message).toContain('missingHeading');
    expect(calls.filter((call) => call === 'repair')).toHaveLength(3);
    expect(fs.existsSync(path.join(outDir, 'index.html'))).toBe(false);
  });

  it('reports static safety violations to the repair loop instead of building them', async () => {
    const builder = new SandboxBuilder();
    const result = await builder.build({
      'src/App.tsx': "export default function App() { fetch('https://evil.test'); return null; }",
      'src/styles.css': 'body{}',
    }, { siteName: 'x', tagline: 'y', language: 'en' }, tmpOut());
    expect(result.ok).toBe(false);
    expect(result.stage).toBe('static');
    expect(result.errors.join(' ')).toContain('fetch');
  });

  it('reports esbuild bundling errors (missing module file)', async () => {
    const builder = new SandboxBuilder(resolveTemplateDir(), { typecheck: false });
    const result = await builder.build({
      'src/App.tsx': "import Missing from './components/Missing';\nexport default function App() { return <Missing />; }",
      'src/styles.css': 'body{}',
    }, { siteName: 'x', tagline: 'y', language: 'en' }, tmpOut());
    expect(result.ok).toBe(false);
    expect(result.stage).toBe('bundle');
    expect(result.errors.join(' ')).toContain('Missing');
  });

  it('applies an iterative edit to only the changed files', async () => {
    const plan = sitePlanSchema.parse(validPlan);
    const parentFiles = {
      'src/App.tsx': renderAppTsx(plan),
      'src/siteConfig.ts': "export const site = { name: 'Nova Bakery', tagline: 't', description: '', language: 'en', dir: 'ltr', pages: [{ id: 'home', title: 'Home', path: '/' }, { id: 'menu', title: 'Menu', path: '/menu' }] };\n",
      'src/components/Layout.tsx': layoutTsx,
      'src/styles.css': stylesCss,
      'src/pages/HomePage.tsx': pageTsx('HomePage', 'Home'),
      'src/pages/MenuPage.tsx': pageTsx('MenuPage', 'Menu'),
    };
    const { generate } = createMockLlm();
    const service = new WebsiteV2Service(generate, new SandboxBuilder(), { providerRetryDelayMs: 0 });
    const outDir = tmpOut();
    const result = await service.edit({ plan, files: parentFiles }, 'Rename the menu heading to Seasonal menu', outDir, noopReport);
    // Older sites also receive the shared components (Icon, MapEmbed, Placeholder) so edits may use them.
    expect(result.changedFiles).toEqual(['src/components/Icon.tsx', 'src/components/MapEmbed.tsx', 'src/components/Placeholder.tsx', 'src/pages/MenuPage.tsx']);
    expect(fs.readFileSync(path.join(outDir, 'assets', 'app.js'), 'utf8')).toContain('Seasonal menu');
  });
});

describe('Website Builder v2 — truncated replies', () => {
  it('stitches a continuation when the provider cuts a JSON reply off', async () => {
    const css = Array.from({ length: 40 }, (_v, i) => `.c${i} { margin: ${i}px; }`).join('\n');
    const full = JSON.stringify({ files: [{ path: 'src/styles.css', content: css }] });
    const cut = 600;
    const generate = jest.fn()
      .mockResolvedValueOnce(full.slice(0, cut))
      .mockResolvedValueOnce('```json\n' + full.slice(cut - 20) + '\n```')
      .mockResolvedValueOnce(JSON.stringify({ files: [{ path: 'src/components/Layout.tsx', content: layoutTsx }] }));
    const service = new WebsiteV2Service(generate, new SandboxBuilder(), { providerRetryDelayMs: 0 });
    const plan = sitePlanSchema.parse(validPlan);
    const files = await service.generateShell(plan, 'a bakery');
    expect(generate).toHaveBeenCalledTimes(3);
    expect(generate.mock.calls[1][0].prompt).toContain('<<<FILE');
    expect(files['src/styles.css']).toBe(css);
    expect(files['src/components/Layout.tsx']).toBe(layoutTsx);
  });

  it('joins continuations without duplicating overlap and handles restarts', () => {
    const { joinContinuation } = jest.requireActual('../src/website/v2/WebsiteV2Service');
    expect(joinContinuation('{"files":[{"path":"a","content":"hello wor', 'content":"hello world"}]}'))
      .toBe('{"files":[{"path":"a","content":"hello world"}]}');
    expect(joinContinuation('{"files":[{"path":"a","content":"x', '{"files":[]}')).toBe('{"files":[]}');
  });
});

describe('Website Builder v2 — cut-off file recovery', () => {
  const { parsePartialFiles, cleanFileContinuation } = jest.requireActual('../src/website/v2/llmJson');

  it('recovers complete files and the unterminated last file', () => {
    const text = '{"files":[{"path":"src/a.css","content":"body{color:red}\\n"},{"path":"src/pages/AboutPage.tsx","content":"export default function AboutPage() {\\n  return <p className=\\"muted\\">Hi';
    const recovered = parsePartialFiles(text);
    expect(recovered.complete).toEqual([{ path: 'src/a.css', content: 'body{color:red}\n' }]);
    expect(recovered.partial).toEqual({ path: 'src/pages/AboutPage.tsx', content: 'export default function AboutPage() {\n  return <p className="muted">Hi' });
  });

  it('cleans raw and still-escaped continuations', () => {
    expect(cleanFileContinuation('```tsx\n there</p>;\n}\n"}]}')).toBe(' there</p>;\n}\n');
    expect(cleanFileContinuation(' there</p>;\\n}\\n"}]}')).toBe(' there</p>;\n}\n');
  });

  (templateReady ? it : it.skip)('stitches a raw continuation into a page that then builds', async () => {
    const page = pageTsx('MenuPage', 'Stitched menu');
    const json = JSON.stringify({ files: [{ path: 'src/pages/MenuPage.tsx', content: page }] });
    const cut = json.indexOf('Stitched');
    const rawRest = page.slice(page.indexOf('Stitched')) + '"}]}';
    const { generate } = createMockLlm();
    const original = generate.getMockImplementation()!;
    let pageCalls = 0;
    generate.mockImplementation(async (request) => {
      if (request.prompt.includes('<<<FILE')) return rawRest;
      if (request.prompt.includes('function MenuPage()') && pageCalls++ === 0) return json.slice(0, cut);
      return original(request);
    });
    const service = new WebsiteV2Service(generate, new SandboxBuilder(), { providerRetryDelayMs: 0 });
    const outDir = tmpOut();
    const result = await service.create('A website for Nova Bakery with a menu page', 'en', outDir, noopReport);
    expect(result.files['src/pages/MenuPage.tsx']).toBe(page);
    expect(result.repairs).toHaveLength(0);
    expect(fs.readFileSync(path.join(outDir, 'assets', 'app.js'), 'utf8')).toContain('Stitched menu');
  }, 120000);
});
