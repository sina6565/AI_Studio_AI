import type { SitePlan, SourceFiles } from './types';

/**
 * Inline text edits without the model: replace exact visible strings in the
 * generated pages and in the plan, then rebuild. Instant, free and
 * deterministic, so fixing a typo or a heading never costs an LLM call.
 */

export interface TextEdit { from: string; to: string }

export interface TextEditResult {
  plan: SitePlan;
  files: SourceFiles;
  applied: Array<TextEdit & { occurrences: number }>;
  missing: string[];
}

/** Characters that would break out of JSX text or a string literal are escaped for the context they land in. */
function forJsxText(value: string): string {
  return value.replace(/[{}<>]/g, (character) => ({ '{': '&#123;', '}': '&#125;', '<': '&lt;', '>': '&gt;' })[character] || character);
}

function forQuoted(value: string, quote: string): string {
  return value.replace(/\\/g, '\\\\').replace(new RegExp(quote, 'g'), '\\' + quote).replace(/\n/g, ' ');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Replace `from` with `to` inside JSX text (between > and <) and inside '…', "…" and `…`
 * literals. Code outside text and literals (identifiers, class names) is left alone.
 */
export function replaceVisibleText(source: string, from: string, to: string): { source: string; count: number } {
  if (!from) return { source, count: 0 };
  let count = 0;
  const needle = new RegExp(escapeRegExp(from), 'g');
  // String literals first (single, double, template without ${}).
  let next = source.replace(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g, (match, quote: string, body: string, offset: number) => {
    if (quote === '`' && body.includes('${')) return match;
    if (!body.includes(from)) return match;
    // Never touch import specifiers or class names / keys / routes.
    const before = source.slice(Math.max(0, offset - 14), offset);
    if (/\bfrom\s*$|\bimport\s*$/.test(before) || /(?:className|key|to|path|id|htmlFor|type|kind|name)=\s*\{?\s*$/.test(before)) return match;
    const replaced = body.replace(needle, () => { count += 1; return forQuoted(to, quote); });
    return quote + replaced + quote;
  });
  // JSX text nodes.
  next = next.replace(/>([^<>{}]+)</g, (match, text: string) => {
    if (!text.includes(from)) return match;
    const replaced = text.replace(needle, () => { count += 1; return forJsxText(to); });
    return '>' + replaced + '<';
  });
  return { source: next, count };
}

function editPlanText(plan: SitePlan, from: string, to: string): SitePlan {
  const swap = (value: string) => (value.includes(from) ? value.split(from).join(to) : value);
  return {
    ...plan,
    siteName: swap(plan.siteName).slice(0, 70) || plan.siteName,
    tagline: swap(plan.tagline).slice(0, 200) || plan.tagline,
    description: swap(plan.description),
    pages: plan.pages.map((page) => ({
      ...page,
      title: swap(page.title).slice(0, 60) || page.title,
      sections: page.sections.map((section) => ({ ...section, heading: swap(section.heading).slice(0, 140) || section.heading, summary: swap(section.summary) })),
    })),
  };
}

export function applyTextEdits(plan: SitePlan, files: SourceFiles, edits: TextEdit[]): TextEditResult {
  let nextPlan = plan;
  const nextFiles: SourceFiles = { ...files };
  const applied: TextEditResult['applied'] = [];
  const missing: string[] = [];
  for (const edit of edits) {
    const from = edit.from.trim();
    const to = edit.to.trim();
    if (!from || from === to) continue;
    let occurrences = 0;
    for (const [filePath, content] of Object.entries(nextFiles)) {
      // siteConfig is regenerated from the plan by the caller; styles have no visible copy.
      if (filePath.endsWith('.css') || filePath === 'src/siteConfig.ts' || filePath === 'src/components/Icon.tsx') continue;
      const result = replaceVisibleText(content, from, to);
      if (result.count) {
        nextFiles[filePath] = result.source;
        occurrences += result.count;
      }
    }
    const beforePlan = JSON.stringify(nextPlan);
    nextPlan = editPlanText(nextPlan, from, to);
    if (JSON.stringify(nextPlan) !== beforePlan) occurrences += 1;
    if (occurrences) applied.push({ from, to, occurrences });
    else missing.push(from);
  }
  return { plan: nextPlan, files: nextFiles, applied, missing };
}

/** Visible strings a user can edit inline: site name, tagline, page titles and section headings. */
export function editableTexts(plan: SitePlan): Array<{ id: string; text: string; pageId?: string; sectionId?: string }> {
  const out: Array<{ id: string; text: string; pageId?: string; sectionId?: string }> = [
    { id: 'siteName', text: plan.siteName },
    { id: 'tagline', text: plan.tagline },
  ];
  for (const page of plan.pages) {
    out.push({ id: `page:${page.id}`, text: page.title, pageId: page.id });
    for (const section of page.sections) out.push({ id: `section:${page.id}:${section.id}`, text: section.heading, pageId: page.id, sectionId: section.id });
  }
  return out;
}
