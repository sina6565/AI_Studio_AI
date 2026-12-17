import type { WorldId } from './worlds';

/**
 * What SINA (the studio's guide character) can point people to. Each topic
 * opens a real screen: a World (with an optional creator mode) or a tab.
 * Texts live in i18n under `guide.topics.<id>`.
 */
export type GuideTopicId = 'game' | 'web' | 'video' | 'music' | 'voice' | 'character' | 'threeD' | 'jobs';

export interface GuideTopic {
  id: GuideTopicId;
  /** Planet art and colour come from this world. */
  world: WorldId;
  /** Creator mode inside the world (e.g. the Audio world's voice mode). */
  mode?: string;
  /** Opens a signed-in tab instead of a world. */
  tab?: 'Jobs';
}

export const GUIDE_TOPICS: GuideTopic[] = [
  { id: 'game', world: 'game' },
  { id: 'web', world: 'web' },
  { id: 'music', world: 'audio', mode: 'music' },
  { id: 'character', world: 'character' },
  { id: 'threeD', world: 'threeD' },
  { id: 'video', world: 'video' },
  { id: 'voice', world: 'audio', mode: 'voice' },
  { id: 'jobs', world: 'web', tab: 'Jobs' },
];

export function getTopic(id: GuideTopicId): GuideTopic {
  return GUIDE_TOPICS.find((t) => t.id === id) ?? GUIDE_TOPICS[0];
}

/** Keywords (EN + FA) that point an idea at a topic; the first topic that matches wins. */
const TOPIC_WORDS: [GuideTopicId, RegExp][] = [
  ['voice', /narrat|voice ?over|read (this|it) aloud|text to speech|\btts\b|گوینده|روایت|خواندن متن|صدای گوینده|متن به گفتار/i],
  ['music', /music|song|soundtrack|melody|beat|\bsfx\b|sound effect|موسیقی|آهنگ|ملودی|ترانه|جلوه صوتی|افکت صوتی/i],
  ['video', /video|film|movie|trailer|clip|animation|ویدئو|ویدیو|فیلم|تیزر|کلیپ|انیمیشن/i],
  ['threeD', /\b3d\b|three[- ]?d|model|glb|mesh|sculpt|سه ?بعدی|سه‌بعدی|مدل/i],
  ['character', /character|hero|mascot|avatar|villain|princess|warrior|شخصیت|قهرمان|کاراکتر|آواتار|جنگجو|شاهزاده/i],
  ['web', /web ?site|website|landing|page|shop|store|portfolio|blog|وب ?سایت|وب‌سایت|سایت|صفحه|فروشگاه|رزومه|وبلاگ/i],
  ['game', /game|play|level|runner|shooter|puzzle|platformer|racing|بازی|مرحله|پازل|مسابقه|تیرانداز/i],
];

/** Which topic an idea is about, or null when SINA should ask. */
export function routeIdea(idea: string): GuideTopicId | null {
  const text = idea.trim();
  if (!text) return null;
  const hit = TOPIC_WORDS.find(([, rx]) => rx.test(text));
  return hit ? hit[0] : null;
}
