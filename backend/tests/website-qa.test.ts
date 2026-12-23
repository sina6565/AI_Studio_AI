import { auditWebsite } from '../src/website/v2/qa';
import { sitePlanSchema } from '../src/website/v2/types';

const plan = sitePlanSchema.parse({
  siteName: 'Demo',
  tagline: 'A demo site',
  language: 'en',
  palette: { primary: '#2563eb', accent: '#f59e0b', background: '#ffffff', surface: '#f8fafc', text: '#0f172a' },
  fontStyle: 'sans',
  pages: [{ id: 'home', title: 'Home', path: '/', purpose: 'Landing', sections: [{ id: 'hero', kind: 'hero', heading: 'Hi' }] }],
});

describe('website QA gate', () => {
  it('passes a clean page', () => {
    const report = auditWebsite(plan, { 'src/pages/HomePage.tsx': '<main><h1>Hi</h1><h2>More</h2><img src="a.png" alt="" /></main>' });
    expect(report.passed).toBe(true);
    expect(report.score).toBe(100);
  });

  it('flags accessibility and safety problems', () => {
    const report = auditWebsite(plan, {
      'src/pages/HomePage.tsx': '<div><h1>A</h1><h1>B</h1><h4>x</h4><img src="a.png" /><a href="#">x</a><button></button><a target="_blank" href="/x">y</a><script src="https://cdn.example.com/x.js"></script></div>',
    });
    const rules = report.findings.map((f) => f.rule);
    expect(report.passed).toBe(false);
    for (const rule of ['img-alt', 'h1-multiple', 'heading-order', 'dead-link', 'empty-control', 'link-rel', 'external-resource']) {
      expect(rules).toContain(rule);
    }
  });

  it('reports a missing page file', () => {
    const report = auditWebsite(plan, {});
    expect(report.findings.map((f) => f.rule)).toContain('page-missing');
  });
});
