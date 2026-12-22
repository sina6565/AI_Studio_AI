import { contrastRatio, resolveColors } from './color';
import { SitePlan, SourceFiles } from './types';

/**
 * Deterministic quality gate for generated websites. Static checks over the
 * source files and the plan (no browser, no model call, no network), so it is
 * free and fast. Findings are reported to the user; they never fail a build.
 */

export type QaSeverity = 'error' | 'warn';

export interface QaFinding {
  rule: string;
  severity: QaSeverity;
  file?: string;
  message: string;
}

export interface QaReport {
  passed: boolean;
  score: number;
  findings: QaFinding[];
  checked: { files: number; pages: number };
}

const PAGE_FILE = /^src\/pages\/.+\.tsx$/;
const ALL_TSX = /\.tsx$/;

function count(text: string, pattern: RegExp): number {
  return (text.match(pattern) || []).length;
}

export function auditWebsite(plan: SitePlan, files: SourceFiles): QaReport {
  const findings: QaFinding[] = [];
  const add = (rule: string, severity: QaSeverity, message: string, file?: string): void => {
    findings.push({ rule, severity, message, file });
  };

  const tsxPaths = Object.keys(files).filter((p) => ALL_TSX.test(p)).sort();
  const pagePaths = tsxPaths.filter((p) => PAGE_FILE.test(p));

  for (const file of tsxPaths) {
    const src = files[file];
    // Images need alternative text (alt="" is allowed for decorative ones).
    for (const tag of src.match(/<img\b[^>]*>/gi) || []) {
      if (!/\balt\s*=/.test(tag)) add('img-alt', 'error', 'An image has no alt attribute.', file);
    }
    // External resources break the preview CSP and the offline export.
    for (const tag of src.match(/<(?:img|script|link|iframe|source|video|audio)\b[^>]*>/gii) || []) {
      const url = /\b(?:src|href)\s*=\s*["'](https?:)?\/\/(?!www\.openstreetmap\.org)[^"']+["']/.exec(tag);
      if (url && !/^<a\b/i.test(tag)) add('external-resource', 'error', 'A remote resource is loaded; the site must be self-contained.', file);
    }
    // New-tab links need rel="noopener".
    for (const tag of src.match(/<a\b[^>]*>/gi) || []) {
      if (/target\s*=\s*["']_blank["']/.test(tag) && !/rel\s*=\s*["'][^"']*noopener/.test(tag)) {
        add('link-rel', 'warn', 'A link opens a new tab without rel="noopener".', file);
      }
      if (/href\s*=\s*["']#["']/.test(tag)) add('dead-link', 'warn', 'A link points to "#" and goes nowhere.', file);
    }
    // Buttons and links with no text and no label.
    for (const match of src.matchAll(/<(button|a)\b([^>]*)>\s*<\/\1>/gi)) {
      if (!/aria-label\s*=/.test(match[2])) add('empty-control', 'error', 'A ' + match[1] + ' has no text and no aria-label.', file);
    }
    if (/\bdangerouslySetInnerHTML\b|\beval\s*\(|\bdocument\.write\b/.test(src)) {
      add('unsafe-code', 'error', 'Unsafe HTML or script injection is used.', file);
    }
    if (/\btabIndex\s*=\s*\{?\s*["']?[1-9]/.test(src)) add('tabindex', 'warn', 'A positive tabindex breaks the natural keyboard order.', file);
  }

  // One h1 per page, and headings should not jump levels.
  for (const file of pagePaths) {
    const src = files[file];
    const h1 = count(src, /<h1\b/gi);
    if (h1 === 0) add('h1-missing', 'warn', 'The page has no main heading (h1).', file);
    if (h1 > 1) add('h1-multiple', 'warn', 'The page has more than one h1.', file);
    const levels = [...src.matchAll(/<h([1-6])\b/gi)].map((m) => Number(m[1]));
    for (let i = 1; i < levels.length; i++) {
      if (levels[i] - levels[i - 1] > 1) {
        add('heading-order', 'warn', 'Heading levels jump from h' + levels[i - 1] + ' to h' + levels[i] + '.', file);
        break;
      }
    }
  }

  for (const page of plan.pages) {
    const expected = 'src/pages/' + page.id.split('-').filter(Boolean).map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join('') + 'Page.tsx';
    if (!files[expected]) add('page-missing', 'error', 'The page "' + page.title + '" has no source file.', expected);
  }

  // Palette: the resolved design colours must keep AA text contrast.
  try {
    const c = resolveColors(plan.palette);
    for (const [name, fg, bg] of [
      ['text on background', c.text, c.background],
      ['text on surface', c.text, c.surface],
      ['muted text', c.muted, c.background],
      ['button label', c.onButton, c.buttonBg],
    ] as const) {
      const ratio = contrastRatio(fg, bg);
      if (ratio < 4.5) add('contrast', 'error', 'Low contrast for ' + name + ' (' + ratio.toFixed(2) + ':1).');
    }
  } catch {
    add('contrast', 'warn', 'The palette could not be checked.');
  }

  const errors = findings.filter((f) => f.severity === 'error').length;
  const warns = findings.length - errors;
  const score = Math.max(0, 100 - errors * 15 - warns * 4);
  return { passed: errors === 0, score, findings, checked: { files: tsxPaths.length, pages: pagePaths.length } };
}
