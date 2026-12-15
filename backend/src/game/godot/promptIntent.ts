/**
 * Negation-aware reading of game prompts (English + Persian).
 *
 * "a platformer without enemies", "بدون دشمن", "no timer", "not too hard":
 * the negated concept must neither pick a genre nor switch a feature on. We
 * find negated concepts clause by clause and return the prompt with those
 * phrases blanked out (for keyword matching) plus the set of negated concepts.
 *
 * Persian keywords are matched at the start of a word: JavaScript's \b does
 * not understand Arabic script, so we use look-behinds on the Arabic block.
 */

export const NEGATABLE_CONCEPTS = ['enemies', 'shooting', 'timer', 'hazards', 'jumping', 'hard', 'easy'] as const;
export type NegatableConcept = (typeof NEGATABLE_CONCEPTS)[number];

const AR = '\\u0621-\\u064A\\u0671-\\u06D3';
/** Persian word that starts a token (optionally followed by suffixes like ها/های). */
const fa = (word: string): string => `(?<![${AR}])${word}[${AR}\\u200C]*`;
const en = (word: string): string => `\\b${word}\\b`;

const CONCEPT_WORDS: Record<NegatableConcept, string[]> = {
  enemies: [en('enem(?:y|ies)'), en('monsters?'), en('zombies?'), en('aliens?'), en('foes?'), en('baddies'), en('waves? of enemies'),
    fa('دشمن'), fa('هیولا'), fa('زامبی'), fa('بیگانه')],
  shooting: [en('shoot(?:ing|er|ers)?'), en('guns?'), en('bullets?'), en('lasers?'), en('weapons?'),
    fa('شلیک'), fa('تفنگ'), fa('تیراندازی'), fa('تیر'), fa('اسلحه')],
  timer: [en('timers?'), en('time ?limits?'), en('clock'), en('countdown'), fa('زمان'), fa('تایمر'), fa('وقت')],
  hazards: [en('hazards?'), en('spikes?'), en('traps?'), en('obstacles?'), en('pits?'), fa('تله'), fa('خار'), fa('مانع'), fa('موانع'), fa('چاله')],
  jumping: [en('jump(?:s|ing)?'), fa('پرش'), fa('پریدن')],
  hard: [en('hard'), en('difficult'), en('challenging'), fa('سخت'), fa('چالش')],
  easy: [en('easy'), en('simple'), fa('آسان'), fa('ساده')],
};

/** Words that negate what follows them in the same clause (up to 3 words later). */
const PRE_NEGATORS = [
  en('without'), en('no'), en('not'), en("don'?t (?:want|need|add|include|have)"), en('never'), en('zero'), en('remove'), en('drop'),
  en('get rid of'), en('minus'), en('free of'), en('lose the'), en('none'), en('nothing'),
  `(?<![${AR}])بدون`, `(?<![${AR}])بی(?:\\u200C|\\s)?(?=(?:دشمن|هیولا|زامبی|زمان|تایمر|وقت|تله|خار|مانع|شلیک|تفنگ))`, `(?<![${AR}])هیچ`, `(?<![${AR}])حذف`, `(?<![${AR}])نه(?![${AR}])`,
];
/** Words that negate what came before them in the same clause (Persian verb-final: "دشمن نباشد", "دشمن‌ها را حذف کن"). */
const POST_NEGATORS = [
  `(?<![${AR}])نباشد`, `(?<![${AR}])نباشه`, `(?<![${AR}])نداشته`, `(?<![${AR}])نداره`, `(?<![${AR}])ندارد`, `(?<![${AR}])نمی\\u200C?خواهم`,
  `(?<![${AR}])نمی\\u200C?خوام`, `(?<![${AR}])حذف`, `(?<![${AR}])برداری`, `(?<![${AR}])بردار`, en('removed'), en('free'),
];

const CLAUSE_SPLIT = /[,.;:!?\n\u060C\u061B\u061F]|\b(?:but|and then|however)\b|(?<![\u0600-\u06FF])(?:ولی|اما)(?![\u0600-\u06FF])/i;

export interface PromptIntent {
  /** The prompt with negated phrases blanked out (for keyword matching). */
  positive: string;
  /** Concepts the prompt explicitly negates. */
  negated: Set<NegatableConcept>;
}

function conceptAt(text: string): { concept: NegatableConcept; index: number; length: number } | null {
  let best: { concept: NegatableConcept; index: number; length: number } | null = null;
  for (const concept of NEGATABLE_CONCEPTS) {
    for (const word of CONCEPT_WORDS[concept]) {
      const m = new RegExp(word, 'i').exec(text);
      if (m && (!best || m.index < best.index)) best = { concept, index: m.index, length: m[0].length };
    }
  }
  return best;
}

/** Up to n whitespace-separated words of text (the reach of a negator). */
function firstWords(text: string, n: number): string {
  const m = text.match(new RegExp(`^\\s*(?:\\S+\\s*){0,${n}}`));
  return m ? m[0] : '';
}
function lastWords(text: string, n: number): string {
  const m = text.match(new RegExp(`(?:\\S+\\s*){0,${n}}$`));
  return m ? m[0] : '';
}

export function readPromptIntent(prompt: string): PromptIntent {
  const negated = new Set<NegatableConcept>();
  const clauses = prompt.split(CLAUSE_SPLIT).filter((c): c is string => typeof c === 'string' && c.length > 0);
  let positive = prompt;
  for (const clause of clauses) {
    let blanked = clause;
    // "without enemies", "no timer", "بدون دشمن" (negator, then up to three words, then the concept;
    // "without any scary enemies or traps" negates both, so keep scanning the reach).
    for (const neg of PRE_NEGATORS) {
      const re = new RegExp(neg, 'gi');
      let m: RegExpExecArray | null;
      while ((m = re.exec(clause))) {
        const after = clause.slice(m.index + m[0].length);
        let reach = firstWords(after, 6);
        let offset = 0;
        let consumed = 0;
        let hit = conceptAt(reach);
        if (hit && hit.index > firstWords(reach, 3).length + 1) hit = null;
        while (hit) {
          negated.add(hit.concept);
          consumed = offset + hit.index + hit.length;
          const rest = reach.slice(hit.index + hit.length);
          // "enemies or traps" / "دشمن و تله": the negation carries over a joiner.
          const joiner = rest.match(/^\s*(?:or|and|nor|,|و|یا)\s*/i);
          if (!joiner) break;
          offset = consumed + joiner[0].length;
          reach = rest.slice(joiner[0].length);
          hit = conceptAt(reach);
          if (hit && hit.index > 2) hit = null;
        }
        if (consumed > 0) {
          const start = m.index;
          const end = m.index + m[0].length + consumed;
          blanked = blanked.slice(0, start) + ' '.repeat(Math.max(0, Math.min(end, blanked.length) - start)) + blanked.slice(Math.min(end, blanked.length));
        }
        if (m[0].length === 0) re.lastIndex += 1;
      }
    }
    // "دشمن نباشد", "enemies removed": concept within three words before a post-negator.
    for (const neg of POST_NEGATORS) {
      const re = new RegExp(neg, 'gi');
      let m: RegExpExecArray | null;
      while ((m = re.exec(clause))) {
        const before = lastWords(clause.slice(0, m.index), 4);
        const hit = conceptAt(before);
        if (hit) {
          negated.add(hit.concept);
          const start = m.index - before.length + hit.index;
          blanked = blanked.slice(0, start) + ' '.repeat(m.index + m[0].length - start) + blanked.slice(m.index + m[0].length);
        }
      }
    }
    if (blanked !== clause) positive = positive.replace(clause, blanked);
  }
  return { positive, negated };
}

/** True when the prompt mentions the concept positively (not only negated). */
export function mentions(intent: PromptIntent, concept: NegatableConcept): boolean {
  return CONCEPT_WORDS[concept].some((w) => new RegExp(w, 'i').test(intent.positive));
}

/** Persian/ASCII digits → number. */
export function normalizeDigits(text: string): string {
  return text.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}
