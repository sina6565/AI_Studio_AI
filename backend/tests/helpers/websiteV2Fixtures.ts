import { TextGenerate } from '../../src/website/v2/types';

export const validPlan = {
  siteName: 'Nova Bakery',
  tagline: 'Fresh sourdough every morning',
  description: 'A neighbourhood bakery.',
  language: 'en',
  palette: { primary: '#b45309', accent: '#0f766e', background: '#fffbeb', surface: '#ffffff', text: '#1c1917' },
  fontStyle: 'serif',
  pages: [
    { id: 'home', title: 'Home', path: '/', purpose: 'Welcome', sections: [{ id: 'hero', kind: 'hero', heading: 'Bread worth waking up for', summary: 'Intro', components: ['cta'] }] },
    { id: 'menu', title: 'Menu', path: '/menu', purpose: 'Products', sections: [{ id: 'breads', kind: 'features', heading: 'Our breads', summary: 'List', components: [] }] },
  ],
  features: ['mobile menu'],
};

export const layoutTsx = `import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { site } from '../siteConfig';

export default function Layout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="app">
      <header className="site-header">
        <Link to="/" className="brand">{site.name}</Link>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>Menu</button>
        <nav className={open ? 'site-nav open' : 'site-nav'}>
          {site.pages.map((page) => (
            <NavLink key={page.id} to={page.path} end={page.path === '/'}>{page.title}</NavLink>
          ))}
        </nav>
      </header>
      <main>{children}</main>
      <footer className="site-footer">© {site.name}</footer>
    </div>
  );
}
`;

export const stylesCss = `:root { --color-primary: #b45309; --color-bg: #fffbeb; --color-text: #1c1917; }
body { margin: 0; background: var(--color-bg); color: var(--color-text); font-family: Georgia, serif; }
.container { width: min(1100px, 92%); margin-inline: auto; }
.section { padding-block: 48px; }
.btn { display: inline-flex; padding: 10px 18px; border-radius: 999px; }
@media (max-width: 640px) { .site-nav { display: none; } .site-nav.open { display: flex; } }
`;

export function pageTsx(component: string, heading: string): string {
  return `import { useState } from 'react';
import { Link } from 'react-router-dom';

const items = ['Sourdough', 'Rye', 'Baguette'];

export default function ${component}() {
  const [count, setCount] = useState(0);
  return (
    <section className="section">
      <div className="container">
        <h1>${heading}</h1>
        <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>
        <button type="button" className="btn" onClick={() => setCount(count + 1)}>Liked {count}</button>
        <Link to="/">Home</Link>
      </div>
    </section>
  );
}
`;
}

/** A page with a deliberate TypeScript error (undefined identifier). */
export function brokenPageTsx(component: string): string {
  return `export default function ${component}() {
  return <section className="section"><h1>{missingHeading}</h1></section>;
}
`;
}

export interface MockLlmOptions {
  plan?: unknown;
  /** Return a broken page for this component on first generation. */
  brokenPage?: string;
  /** How repair calls respond: 'fix' repairs, 'still-broken' keeps the error. */
  repair?: 'fix' | 'still-broken';
  editResponse?: unknown;
}

export function createMockLlm(options: MockLlmOptions = {}): { generate: jest.MockedFunction<TextGenerate>; calls: string[] } {
  const calls: string[] = [];
  const generate = jest.fn(async ({ system, prompt }: { system: string; prompt: string }) => {
    if (system.includes('planning a small multi-page')) {
      calls.push('plan');
      return '```json\n' + JSON.stringify(options.plan ?? validPlan) + '\n```';
    }
    if (prompt.includes('"path":"src/styles.css"')) {
      calls.push('styles');
      return JSON.stringify({ files: [{ path: 'src/styles.css', content: stylesCss }] });
    }
    if (prompt.includes('"path":"src/components/Layout.tsx"')) {
      calls.push('layout');
      return JSON.stringify({ files: [{ path: 'src/components/Layout.tsx', content: layoutTsx }] });
    }
    const pageMatch = prompt.match(/default-exports `function (\w+)\(\)`/);
    if (pageMatch) {
      const component = pageMatch[1];
      calls.push('page:' + component);
      const content = options.brokenPage === component ? brokenPageTsx(component) : pageTsx(component, component + ' heading');
      return 'Here you go:\n' + JSON.stringify({ files: [{ path: `src/pages/${component}.tsx`, content }] });
    }
    if (system.includes('You fix build errors')) {
      calls.push('repair');
      const component = options.brokenPage || 'MenuPage';
      const content = options.repair === 'still-broken' ? brokenPageTsx(component) : pageTsx(component, 'Repaired ' + component);
      return JSON.stringify({ files: [{ path: `src/pages/${component}.tsx`, content }] });
    }
    if (system.includes('You edit an existing')) {
      calls.push('edit');
      return JSON.stringify(options.editResponse ?? { files: [{ path: 'src/pages/MenuPage.tsx', content: pageTsx('MenuPage', 'Seasonal menu') }] });
    }
    calls.push('unknown');
    return '{}';
  }) as jest.MockedFunction<TextGenerate>;
  return { generate, calls };
}
