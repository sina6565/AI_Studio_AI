/**
 * SINA game genre registry — the one place a genre is declared.
 *
 * Every genre the one-prompt Godot builder can make has exactly one entry
 * here: its id, names (English + Persian), the vetted GDScript templates it
 * copies, the keywords the planner reads in English and Persian prompts, the
 * text and controls it shows, the screen orientation it targets, and two
 * sample prompts (EN + FA) that the unit tests, the real-Godot integration
 * test and CI build and boot for every genre. The scene construction lives in
 * a matching GenreBuilder (genres/builders.ts + one file per genre) and the
 * vetted templates in tools/godot-engine-runner/vetted/. See docs/GAME_GENRES.md
 * ("Adding a genre").
 *
 * The model never writes GDScript: it only fills the zod data plan
 * (gamePlan.ts); a genre's rules, autopilot and self-test live in its vetted
 * templates.
 */
import type { VettedScriptId } from '../../../engine/types';
import { readPromptIntent } from '../promptIntent';

/** Ids of every buildable genre, in registry order (also the planner's tie-break order). */
export const GAME_GENRES = ['arena3d', 'platformer2d', 'topdown_shooter2d', 'runner2d', 'runner3d', 'slide_puzzle', 'maze', 'match3', 'flyer2d', 'quiz', 'racing2d', 'tower_defense2d', 'memory_pairs', 'edu_learn'] as const;
export type GameGenre = (typeof GAME_GENRES)[number];

export interface Bilingual { en: string; fa: string }

export interface GenreDefinition {
  id: GameGenre;
  /** Short name shown in the Studio genre picker and API listing. */
  label: Bilingual;
  /** One line describing the game (UI + the model's genre menu). */
  summary: Bilingual;
  dimension: '2d' | '3d';
  /** Screen the layout is designed for; portrait genres set a 720x1280 viewport. */
  orientation: 'landscape' | 'portrait';
  /** Godot project template the build starts from. */
  projectTemplate: 'empty_2d' | 'empty_3d';
  /**
   * Vetted scripts copied into the project (must exist in tools/godot-engine-runner/vetted/).
   * 'soak_probe' turns on the Phase 2 soak gate for the genre (its scene must add the Soak node).
   */
  templates: readonly VettedScriptId[];
  /**
   * Planner keywords. strong = names the genre (+3), weak = hints at it (+1).
   * Persian words use fa() so they never match inside a longer unrelated word.
   * Genres without keywords are only chosen by special rules or explicitly.
   */
  keywords?: { strong: RegExp; weak?: RegExp };
  /** A strong keyword of this genre wins over a bare "3D" cue (which otherwise means arena3d). */
  beats3dCue?: boolean;
  /** English title suffix for keyword-planned games ("Forest Leap"). */
  titleSuffix: string;
  /** Persian title for keyword-planned games, from the theme's world name and item plural. */
  titleFa: (world: string, items: string) => string;
  /** Default lose text when the plan has none. */
  loseText: Bilingual;
  /** Controls hint shown on the game page (keyboard + touch). */
  controls: Bilingual;
  /** Whether a "time"/"fast" prompt may turn on a level timer. */
  allowsTimer: boolean;
  /** What the plan's generic numbers mean for this genre (fed to the model). */
  planNotes: string;
  /** Prompts that must detect as this genre and build + pass the self-test (EN + FA). */
  samples: Bilingual;
  /** Marker the genre's headless self-test prints when it proves the game winnable. */
  passMarker: string;
}

/** Persian word that must not continue an unrelated longer word (JS \b does not work for Arabic script). */
export function fa(word: string, allowSuffix = true): string {
  return `(?<![\u0600-\u06FF])${word}${allowSuffix ? '' : '(?![\u0600-\u06FF])'}`;
}

const rx = (parts: string[]): RegExp => new RegExp(parts.join('|'), 'i');

const DEFINITIONS: Record<GameGenre, GenreDefinition> = {
  arena3d: {
    id: 'arena3d',
    label: { en: '3D collect-them-all', fa: 'جمع‌آوری سه‌بعدی' },
    summary: { en: '3D arena: collect every item, optional timer', fa: 'میدان سه‌بعدی: همه‌ی آیتم‌ها را جمع کن، با تایمر اختیاری' },
    dimension: '3d',
    orientation: 'landscape',
    projectTemplate: 'empty_3d',
    templates: ['player_3d', 'follow_camera_3d', 'collectible_3d', 'spinner_3d', 'game_manager', 'hud', 'soak_probe', 'sina_media', 'pro_world_3d', 'pro_model_3d', 'pro_fx_3d'],
    titleSuffix: 'Run',
    titleFa: (_world, items) => `شکار ${items}`,
    loseText: { en: "Time's up!", fa: 'وقت تمام شد!' },
    controls: {
      en: 'Move: arrow keys / WASD · Jump: Space · Mobile: drag',
      fa: 'حرکت: کلیدهای جهت یا WASD — پرش: Space — موبایل: بکشید',
    },
    allowsTimer: true,
    planNotes: 'collectibleCount = items to collect; obstacleCount, arenaSize, timeLimitSeconds apply',
    samples: { en: 'A neon cyber city where I collect 12 data chips before time runs out', fa: 'یک بازی سه بعدی فضایی با ۶ ستاره' },
    passMarker: 'SINA_AUTOTEST_PASS collected=',
  },
  platformer2d: {
    id: 'platformer2d',
    label: { en: '2D platformer', fa: 'پلتفرمر دوبعدی' },
    summary: { en: '2D side-scroller: run and jump across platforms, avoid spikes, reach the flag', fa: 'دوبعدی افقی: بدو و روی سکوها بپر، از خارها دوری کن و به پرچم برس' },
    dimension: '2d',
    orientation: 'landscape',
    projectTemplate: 'empty_2d',
    templates: ['hud', 'touch_button', 'backdrop_2d', 'block_2d', 'pickup_2d', 'hazard_2d', 'goal_2d', 'player_side_2d', 'side_game_2d', 'soak_probe', 'sina_media'],
    keywords: {
      strong: rx(['platformer', 'platform game', 'platforms', 'side[- ]?scroll', 'mario', 'jump and run', "jump 'n' run",
        fa('پلتفرمر'), fa('پلتفرم'), fa('سکو'), fa('سکوها')]),
      weak: rx(['\\bjump', '\\bleap', '\\bhop\\b', 'flag', fa('پرش'), fa('بپر'), fa('پریدن'), fa('پرچم')]),
    },
    titleSuffix: 'Leap',
    titleFa: (world) => `پرش در ${world}`,
    loseText: { en: 'Game over', fa: 'باختی!' },
    controls: {
      en: 'Run: ← → or A D · Jump: Space / ↑ / W · Mobile: on-screen buttons',
      fa: 'حرکت: ← → یا A D — پرش: Space یا ↑ یا W — موبایل: دکمه‌های روی صفحه',
    },
    allowsTimer: true,
    planNotes: 'levelLength = platforms; collectibleCount, lives, difficulty apply',
    samples: { en: 'A mario style platformer in a forest with 10 seeds', fa: 'یک بازی پلتفرمر در جنگل با ۸ دانه' },
    passMarker: 'SINA_AUTOTEST_PASS genre=platformer2d',
  },
  topdown_shooter2d: {
    id: 'topdown_shooter2d',
    label: { en: 'Top-down shooter', fa: 'تیراندازی از بالا' },
    summary: { en: '2D top-down arena survival: move and shoot waves of enemies', fa: 'بقا در میدان از نمای بالا: حرکت کن و موج دشمن‌ها را بزن' },
    dimension: '2d',
    orientation: 'landscape',
    projectTemplate: 'empty_2d',
    templates: ['hud', 'touch_button', 'backdrop_2d', 'block_2d', 'player_top_2d', 'shooter_game_2d', 'soak_probe', 'sina_media'],
    keywords: {
      strong: rx(['shooter', 'shoot ?em', 'top[- ]?down', 'twin[- ]?stick', 'bullet hell', 'space invaders', 'arena survival', 'survival arena',
        fa('تیراندازی'), fa('شوتر'), fa('تیرانداز')]),
      weak: rx(['shoot', '\\bguns?\\b', 'blast', 'zombie', 'enem(y|ies)', '\\bwaves?\\b', 'laser', 'alien', 'survive',
        fa('شلیک'), fa('تفنگ'), fa('دشمن'), fa('زامبی'), fa('بیگانه'), fa('لیزر')]),
    },
    titleSuffix: 'Blaster',
    titleFa: (world) => `نبرد ${world}`,
    loseText: { en: 'Game over', fa: 'باختی!' },
    controls: {
      en: 'Move: arrow keys / WASD · Shoot: Space / J / mouse (auto-aim) · Mobile: on-screen buttons',
      fa: 'حرکت: کلیدهای جهت یا WASD — شلیک: Space یا J یا ماوس (نشانه‌گیری خودکار) — موبایل: دکمه‌های روی صفحه',
    },
    allowsTimer: false,
    planNotes: 'waves = enemy waves; obstacleCount, lives, difficulty apply',
    samples: { en: 'A top-down space shooter with alien waves', fa: 'یک بازی تیراندازی سخت در شهر نئونی' },
    passMarker: 'SINA_AUTOTEST_PASS genre=topdown_shooter2d',
  },
  runner2d: {
    id: 'runner2d',
    label: { en: '2D endless runner', fa: 'دونده‌ی دوبعدی' },
    summary: { en: '2D auto-runner: jump over obstacles and pits until the finish distance', fa: 'دونده‌ی خودکار دوبعدی: از مانع‌ها و چاله‌ها بپر تا به خط پایان برسی' },
    dimension: '2d',
    orientation: 'landscape',
    projectTemplate: 'empty_2d',
    templates: ['hud', 'touch_button', 'backdrop_2d', 'block_2d', 'pickup_2d', 'hazard_2d', 'goal_2d', 'player_side_2d', 'side_game_2d', 'soak_probe', 'sina_media'],
    keywords: {
      strong: rx(['runner', 'endless', 'auto[- ]?run', 'infinite run', 'temple run', 'subway', 'dash game', 'running game',
        fa('دونده'), fa('دویدن'), fa('بی\u200C?پایان'), fa('رانر')]),
      weak: rx(['\\brun\\b', '\\brunning\\b', 'escape', 'chase', fa('فرار'), fa('بدو', false), fa('تعقیب')]),
    },
    titleSuffix: 'Dash',
    titleFa: (world) => `دونده‌ی ${world}`,
    loseText: { en: 'Game over', fa: 'باختی!' },
    controls: {
      en: 'You run automatically · Jump: Space / ↑ / W · Mobile: jump button',
      fa: 'دویدن خودکار است — پرش: Space یا ↑ یا W — موبایل: دکمه‌ی پرش',
    },
    allowsTimer: false,
    planNotes: 'levelLength = finish distance x10 m; lives, difficulty apply',
    samples: { en: 'An endless runner in the desert, jump over cactus', fa: 'یک بازی دونده در کویر' },
    passMarker: 'SINA_AUTOTEST_PASS genre=runner2d',
  },
  runner3d: {
    id: 'runner3d',
    label: { en: '3D lane runner', fa: 'دونده‌ی سه‌بعدی' },
    summary: { en: '3D lane runner: auto-run on 3 lanes, swipe to change lane, jump or slide past obstacles, collect coins', fa: 'دونده‌ی سه‌بعدی سه‌مسیره: مسیر عوض کن، بپر یا سُر بخور و سکه جمع کن' },
    dimension: '3d',
    orientation: 'landscape',
    projectTemplate: 'empty_3d',
    templates: ['hud', 'follow_camera_3d', 'runner_player_3d', 'runner_obstacle', 'runner_pickup', 'runner_manager', 'soak_probe', 'sina_media', 'pro_world_3d', 'pro_model_3d', 'pro_fx_3d'],
    titleSuffix: 'Rush',
    titleFa: (world) => `مسیر ${world}`,
    loseText: { en: 'You crashed!', fa: 'برخورد کردی!' },
    controls: {
      en: 'You run automatically · Lane: ← → / A D · Jump: ↑ / Space · Slide: ↓ · Mobile: swipe (tap = jump)',
      fa: 'دویدن خودکار است — تغییر مسیر: ← → یا A D — پرش: ↑ یا Space — سُر خوردن: ↓ — موبایل: انگشت را بکشید (لمس = پرش)',
    },
    allowsTimer: false,
    planNotes: 'levelLength = track length x25 m; difficulty applies',
    samples: { en: 'A 3D lane runner in a neon city like subway surfers', fa: 'یک بازی دونده سه بعدی سخت در برف' },
    passMarker: 'SINA_AUTOTEST_PASS genre=runner3d',
  },
  match3: {
    id: 'match3',
    label: { en: 'Match-3 puzzle', fa: 'پازل جورچین سه‌تایی' },
    summary: { en: 'Match-3 puzzle: swap neighbouring gems to line up 3+, reach the target score before the moves run out', fa: 'پازل سه‌تایی: جواهرهای کنار هم را جابه‌جا کن تا ۳ تا یا بیشتر ردیف شوند و پیش از تمام شدن حرکت‌ها به امتیاز هدف برس' },
    dimension: '2d',
    orientation: 'portrait',
    projectTemplate: 'empty_2d',
    templates: ['hud', 'backdrop_2d', 'match3_game', 'soak_probe', 'sina_media'],
    keywords: {
      strong: rx(['match[- ]?(3|three)\\b', 'three in a row', '3 in a row', 'candy crush', 'bejeweled', 'puzzle', 'swap (the )?gems',
        fa('پازل'), fa('جورچین'), fa('معما'), fa('سه\u200C?تایی'), fa('مچ\\s?تری')]),
      weak: rx(['\\bgems?\\b', 'jewels?', '\\bswap', '\\btiles?\\b', 'combo', fa('جواهر'), fa('الماس'), fa('جابه\u200C?جا'), fa('ترکیب')]),
    },
    beats3dCue: true,
    titleSuffix: 'Match',
    titleFa: (world) => `پازل ${world}`,
    loseText: { en: 'Out of moves', fa: 'حرکت‌ها تمام شد!' },
    controls: {
      en: 'Swap gems: drag a gem onto a neighbour, or tap two neighbours · Keyboard: arrows move, Space grabs, an arrow swaps · Mobile: drag',
      fa: 'جابه‌جایی: جواهر را روی همسایه‌اش بکشید یا دو خانه‌ی کنار هم را لمس کنید — صفحه‌کلید: جهت‌ها حرکت، Space برداشتن، جهت جابه‌جا — موبایل: بکشید',
    },
    allowsTimer: false,
    planNotes: 'levelLength x2 = moves (12..40); difficulty sets the target score per move and how many gem kinds',
    samples: { en: 'A match-3 puzzle with shiny jewels in a candy land', fa: 'یک بازی پازل جورچین سه‌تایی با جواهر در جنگل' },
    passMarker: 'SINA_AUTOTEST_PASS genre=match3',
  },
  flyer2d: {
    id: 'flyer2d',
    label: { en: 'Endless flyer', fa: 'پرواز بی‌پایان' },
    summary: { en: 'Tap-to-flap flyer: fly through the gaps between gates, every gate scores, pass them all to win', fa: 'پرواز با لمس: از شکاف بین دروازه‌ها رد شو؛ هر دروازه امتیاز دارد و با رد شدن از همه می‌بری' },
    dimension: '2d',
    orientation: 'portrait',
    projectTemplate: 'empty_2d',
    templates: ['hud', 'backdrop_2d', 'flyer_game', 'soak_probe', 'sina_media'],
    keywords: {
      strong: rx(['flappy', 'flyer', 'flying game', 'fly through', 'tap to fly', 'tap to flap', 'helicopter game', 'flap',
        fa('پرواز'), fa('فلپی')]),
      weak: rx(['\\bfly', '\\bbirds?\\b', '\\bwings?\\b', '\\bpipes?\\b', 'plane', 'helicopter', 'glide',
        fa('پرنده'), fa('بال'), fa('هواپیما'), fa('هلیکوپتر'), fa('پرواز'), fa('لوله')]),
    },
    beats3dCue: true,
    titleSuffix: 'Flight',
    titleFa: (world) => `پرواز در ${world}`,
    loseText: { en: 'Game over', fa: 'باختی!' },
    controls: {
      en: 'Flap: tap / click / Space / ↑ / W · Fly through the gaps · Mobile: tap anywhere',
      fa: 'بال زدن: لمس، کلیک، Space، ↑ یا W — از شکاف‌ها رد شو — موبایل: هر جای صفحه را لمس کنید',
    },
    allowsTimer: false,
    planNotes: 'levelLength x2 = gates to pass (10..36); lives and difficulty (gap size, speed) apply',
    samples: { en: 'A flappy style endless flyer where a little bird flies through gaps in the clouds', fa: 'یک بازی پرواز با یک پرنده که از بین ستون‌ها رد می‌شود' },
    passMarker: 'SINA_AUTOTEST_PASS genre=flyer2d',
  },
  quiz: {
    id: 'quiz',
    label: { en: 'Quiz / trivia', fa: 'کوئیز و مسابقه‌ی اطلاعات' },
    summary: { en: 'Trivia quiz: four answers per question, a timer, lives and a score; questions on the user\'s topic', fa: 'کوئیز: هر سؤال چهار گزینه، تایمر، جان و امتیاز؛ سؤال‌ها درباره‌ی موضوع دلخواه' },
    dimension: '2d',
    orientation: 'portrait',
    projectTemplate: 'empty_2d',
    templates: ['hud', 'backdrop_2d', 'quiz_game', 'soak_probe', 'sina_media'],
    keywords: {
      strong: rx(['\\bquiz', 'trivia', 'question game', 'questions? and answers?', 'general knowledge', 'test (your|my) knowledge', 'multiple choice',
        fa('کوئیز'), fa('کویز'), fa('اطلاعات عمومی'), fa('پرسش\\s?و\\s?پاسخ'), fa('سؤال\\s?و\\s?جواب'), fa('سوال\\s?و\\s?جواب'), fa('مسابقه\u200C?ی اطلاعات'), fa('چهارگزینه')]),
      weak: rx(['\\bquestions?\\b', '\\banswers?\\b', 'knowledge', 'facts', 'learn', 'school', 'exam',
        fa('سؤال'), fa('سوال'), fa('پرسش'), fa('جواب'), fa('پاسخ'), fa('دانستنی'), fa('آزمون'), fa('امتحان'), fa('معلومات')]),
    },
    beats3dCue: true,
    titleSuffix: 'Quiz',
    titleFa: (world) => `کوئیز ${world}`,
    loseText: { en: 'Game over', fa: 'باختی!' },
    controls: {
      en: 'Answer: tap / click an option, or press 1-4 · ↑ ↓ + Enter also work · Mobile: tap an answer',
      fa: 'پاسخ: گزینه را لمس یا کلیک کنید یا ۱ تا ۴ را بزنید — ↑ ↓ و Enter هم کار می‌کند — موبایل: پاسخ را لمس کنید',
    },
    allowsTimer: false,
    planNotes: 'fill "questions" (5..12, on the user\'s topic); levelLength x0.8 = questions when none are given; difficulty sets seconds per question (20/15/10); lives apply',
    samples: { en: 'A general knowledge trivia quiz with questions about space and nature', fa: 'یک کوئیز اطلاعات عمومی فارسی با سؤال‌های جالب' },
    passMarker: 'SINA_AUTOTEST_PASS genre=quiz',
  },
  edu_learn: {
    id: 'edu_learn',
    label: { en: 'Learning game (from a lesson)', fa: 'بازی آموزشی (از روی درس)' },
    summary: { en: 'Learning game from a pasted lesson or topic: quiz battle against a rival, flashcard race or fill-the-gap word game', fa: 'بازی آموزشی از روی درس یا موضوع: نبرد کوئیز با رقیب، مسابقه‌ی فلش‌کارت یا بازی کلمه با جای خالی' },
    dimension: '2d',
    orientation: 'portrait',
    projectTemplate: 'empty_2d',
    templates: ['hud', 'backdrop_2d', 'quiz_game', 'soak_probe', 'sina_media'],
    keywords: {
      strong: rx(['educational game', 'learning game', 'study game', 'flash\\s?cards?', 'from (this|my|the) (lesson|notes|chapter|text)', '\\blesson\\b', 'vocabulary', 'spelling game', 'word game', 'fill (in )?the (gap|blank)',
        fa('بازی آموزشی'), fa('بازی یادگیری'), fa('فلش\\s?\u200C?کارت'), fa('از روی (این )?درس', false), fa('درس', false), fa('درس\u200C?(ها|های)'), fa('جای خالی'), fa('بازی (با )?کلمه'), fa('لغت'), fa('واژه')]),
      weak: rx(['study', 'homework', 'revise', 'revision', 'chapter', 'students?', 'teach', 'class(room)?',
        fa('یادگیری'), fa('آموزش'), fa('دانش\u200C?آموز'), fa('کلاس'), fa('مدرسه'), fa('تمرین')]),
    },
    beats3dCue: true,
    titleSuffix: 'Learning Game',
    titleFa: (world) => `بازی آموزشی ${world}`,
    loseText: { en: 'Practice again!', fa: 'دوباره تمرین کن!' },
    controls: {
      en: 'Answer: tap / click a card option, or press 1-4 · ↑ ↓ + Enter also work · Mobile: tap an answer',
      fa: 'پاسخ: گزینه را لمس یا کلیک کنید یا ۱ تا ۴ را بزنید — ↑ ↓ و Enter هم کار می‌کند — موبایل: پاسخ را لمس کنید',
    },
    allowsTimer: false,
    planNotes: 'paste-a-lesson game: fill "questions" (5..12) ONLY from facts in the user\'s lesson text, and "eduMode" ("quiz_battle" | "flashcard_race" | "word_game"); difficulty sets the timer and the rival; lives apply',
    samples: {
      en: 'Make a learning game from this lesson: Photosynthesis: the process plants use to turn light into food. Chlorophyll is the green pigment that absorbs light. Stomata are tiny pores that let carbon dioxide into the leaf. Glucose is the sugar plants make and store as energy.',
      fa: 'از روی این درس یک بازی آموزشی بساز: فتوسنتز یعنی فرایندی که گیاه با نور غذا می‌سازد. کلروفیل یعنی رنگدانه‌ی سبزی که نور را جذب می‌کند. روزنه یعنی منفذ ریزی که هوا را وارد برگ می‌کند. گلوکز یعنی قندی که گیاه به‌عنوان انرژی ذخیره می‌کند.',
    },
    passMarker: 'SINA_AUTOTEST_PASS genre=edu_learn',
  },
  racing2d: {
    id: 'racing2d',
    label: { en: 'Top-down racing', fa: 'مسابقه‌ی ماشین از بالا' },
    summary: { en: 'Top-down lap racing: steer round a winding track against three rivals, finish on the podium to win', fa: 'مسابقه‌ی دوری از نمای بالا: در پیست پرپیچ‌وخم با سه رقیب برانید و روی سکو تمام کنید' },
    dimension: '2d',
    orientation: 'portrait',
    projectTemplate: 'empty_2d',
    templates: ['hud', 'touch_button', 'racing_game', 'soak_probe', 'sina_media'],
    keywords: {
      strong: rx(['racing', '\\brace\\b', 'race car', 'car game', 'kart', 'rally', 'grand prix', 'drift', 'formula',
        fa('مسابقه\u200C?ی ماشین'), fa('ماشین\u200C?سواری'), fa('اتومبیل\u200C?رانی'), fa('رانندگی'), fa('پیست'), fa('ریس'), fa('کارت\\s?سواری')]),
      weak: rx(['\\bcars?\\b', 'track', '\\blaps?\\b', 'speed', 'driv', 'motor', fa('ماشین'), fa('خودرو'), fa('مسابقه'), fa('سرعت'), fa('موتور')]),
    },
    beats3dCue: true,
    titleSuffix: 'Racer',
    titleFa: (world) => `مسابقه در ${world}`,
    loseText: { en: 'Off the podium', fa: 'به سکو نرسیدی!' },
    controls: {
      en: 'The car speeds up by itself · Steer: ← → or A D · Brake: ↓ / S · Mobile: on-screen ◀ ▶ and brake',
      fa: 'ماشین خودش گاز می‌دهد — فرمان: ← → یا A D — ترمز: ↓ یا S — موبایل: دکمه‌های ◀ ▶ و ترمز',
    },
    allowsTimer: false,
    planNotes: 'levelLength / 4 = laps (2..4); difficulty sets rival speed and track width',
    samples: { en: 'A top-down car racing game on a desert track', fa: 'یک بازی مسابقه‌ی ماشین در پیست برفی' },
    passMarker: 'SINA_AUTOTEST_PASS genre=racing2d',
  },
  tower_defense2d: {
    id: 'tower_defense2d',
    label: { en: 'Tower defense', fa: 'دفاع از برج' },
    summary: { en: 'Tower defense: build and upgrade towers beside the path, stop every wave of enemies before they get through', fa: 'دفاع از برج: کنار مسیر برج بساز و ارتقا بده و جلوی همه‌ی موج‌های دشمن را بگیر' },
    dimension: '2d',
    orientation: 'portrait',
    projectTemplate: 'empty_2d',
    templates: ['hud', 'backdrop_2d', 'td_game', 'soak_probe', 'sina_media'],
    keywords: {
      strong: rx(['tower ?defen[cs]e', '\\btd\\b', 'defend the (base|castle|tower|village)', 'build towers', 'turrets?',
        fa('دفاع از برج'), fa('برج\u200C?دفاعی'), fa('تاور\\s?دیفنس'), fa('دفاع از قلعه'), fa('برج\\s?بساز')]),
      weak: rx(['tower', 'defen[cs]e', 'castle', 'fortress', 'protect', 'waves', fa('برج'), fa('دفاع'), fa('قلعه'), fa('محافظت')]),
    },
    beats3dCue: true,
    titleSuffix: 'Defense',
    titleFa: (world) => `دفاع از ${world}`,
    loseText: { en: 'The base fell', fa: 'پایگاه سقوط کرد!' },
    controls: {
      en: 'Build: tap a free square next to the path · Upgrade: tap a tower · Keyboard: arrows + Space · Mobile: tap',
      fa: 'ساختن: خانه‌ی خالی کنار مسیر را لمس کنید — ارتقا: برج را لمس کنید — صفحه‌کلید: جهت‌ها و Space — موبایل: لمس',
    },
    allowsTimer: false,
    planNotes: 'waves + 2 = enemy waves (3..8); difficulty sets lives, gold and enemy strength',
    samples: { en: 'A tower defense game where I defend the castle from goblins', fa: 'یک بازی دفاع از برج در جنگل' },
    passMarker: 'SINA_AUTOTEST_PASS genre=tower_defense2d',
  },
  slide_puzzle: {
    id: 'slide_puzzle',
    label: { en: 'Sliding puzzle', fa: 'پازل لغزنده' },
    summary: { en: 'Sliding-tile puzzle: slide the numbered tiles into the gap until they run in order, within a move limit', fa: 'پازل لغزنده: کاشی‌های شماره‌دار را به سمت خانه‌ی خالی بلغزان تا به ترتیب شوند، در تعداد حرکت محدود' },
    dimension: '2d',
    orientation: 'portrait',
    projectTemplate: 'empty_2d',
    templates: ['hud', 'backdrop_2d', 'slide_game', 'soak_probe', 'sina_media'],
    keywords: {
      strong: rx(['sliding (tile )?puzzle', 'slide (tile )?puzzle', 'slider puzzle', 'tile slid', '15[- ]puzzle', 'fifteen puzzle', 'number puzzle', 'sliding tiles?', 'slide the tiles',
        fa('پازل\\s?لغزنده'), fa('پازل\\s?کشویی'), fa('جورچین\\s?لغزنده'), fa('بازی\\s?۱۵'), fa('پازل\\s?اعداد'), fa('پازل\\s?عددی')]),
      weak: rx(['\\bslid(e|ing)\\b', 'tiles? in order', 'numbered tiles?', fa('بلغزان'), fa('لغزش'), fa('کاشی')]),
    },
    beats3dCue: true,
    titleSuffix: 'Slide',
    titleFa: (world) => `پازل ${world}`,
    loseText: { en: 'Out of moves', fa: 'حرکت‌ها تمام شد!' },
    controls: {
      en: 'Slide: tap a tile in the gap\'s row or column · Keyboard: arrows slide the tile next to the gap · Mobile: tap',
      fa: 'لغزاندن: کاشی هم‌ردیف یا هم‌ستون خانه‌ی خالی را لمس کنید — صفحه‌کلید: جهت‌ها کاشی کنار خانه‌ی خالی را می‌لغزانند — موبایل: لمس',
    },
    allowsTimer: false,
    planNotes: 'levelLength sets how scrambled the board is (16..60 moves); difficulty hard = 4x4 board, otherwise 3x3; the move limit is 3x the scramble + 30',
    samples: { en: 'A sliding tile puzzle with numbered stone tiles in an ancient temple', fa: 'یک بازی پازل لغزنده با کاشی‌های شماره‌دار در یک معبد' },
    passMarker: 'SINA_AUTOTEST_PASS genre=slide_puzzle',
  },
  maze: {
    id: 'maze',
    label: { en: 'Maze', fa: 'هزارتو' },
    summary: { en: 'Maze: find the way from the start to the exit through a seeded labyrinth, collecting gems within a step limit', fa: 'هزارتو: در یک پیچ‌درپیچ راه را از شروع تا خروج پیدا کن و جواهرها را جمع کن، در تعداد گام محدود' },
    dimension: '2d',
    orientation: 'portrait',
    projectTemplate: 'empty_2d',
    templates: ['hud', 'backdrop_2d', 'maze_game', 'soak_probe', 'sina_media'],
    keywords: {
      strong: rx(['\\bmaze', 'labyrinth', 'find the exit', 'find (the|a) way out', 'escape the (maze|labyrinth)', fa('هزارتو'), fa('هزار\\s?تو'), fa('پیچ\\s?در\\s?پیچ'), fa('لابیرینت'), fa('مارپیچ')]),
      weak: rx(['\\bexit\\b', 'way out', 'corridors?', fa('راه خروج'), fa('خروجی')]),
    },
    beats3dCue: true,
    titleSuffix: 'Maze',
    titleFa: (world) => `هزارتوی ${world}`,
    loseText: { en: 'Out of steps', fa: 'گام‌ها تمام شد!' },
    controls: {
      en: 'Move: tap the side of the hero you want to go · Keyboard: arrows · Mobile: tap',
      fa: 'حرکت: سمتی را که می‌خواهید بروید لمس کنید — صفحه‌کلید: جهت‌ها — موبایل: لمس',
    },
    allowsTimer: false,
    planNotes: 'difficulty sets the maze size (6x8 / 8x10 / 10x13); levelLength adds up to +2 columns and +3 rows; the step limit is 3x the cell count',
    samples: { en: 'A maze game where I find the exit of an ancient labyrinth and collect gems', fa: 'یک بازی هزارتو که باید راه خروج را پیدا کنم و جواهر جمع کنم' },
    passMarker: 'SINA_AUTOTEST_PASS genre=maze',
  },
  memory_pairs: {
    id: 'memory_pairs',
    label: { en: 'Memory pairs', fa: 'جفت‌یابی حافظه' },
    summary: { en: 'Memory cards: flip two cards per turn and find every matching pair within a turn limit', fa: 'کارت‌های حافظه: در هر نوبت دو کارت را بچرخان و همه‌ی جفت‌های یکسان را در تعداد نوبت محدود پیدا کن' },
    dimension: '2d',
    orientation: 'portrait',
    projectTemplate: 'empty_2d',
    templates: ['hud', 'backdrop_2d', 'memory_game', 'soak_probe', 'sina_media'],
    keywords: {
      strong: rx(['memory (card )?(game|match|pairs?)', 'card matching', 'matching (cards|pairs)', 'match(ing)? the pairs', 'concentration game', 'flip (the )?cards?', 'find the pairs?', 'pairs? game',
        fa('بازی\\s?حافظه'), fa('جفت\\s?یابی'), fa('جفت\\s?کردن'), fa('کارت\\s?های\\s?یکسان'), fa('کارت\\s?حافظه'), fa('حافظه\\s?تصویری')]),
      weak: rx(['\\bmemory\\b', 'remember', 'pairs?\\b', fa('حافظه'), fa('جفت')]),
    },
    beats3dCue: true,
    titleSuffix: 'Memory',
    titleFa: (world) => `حافظه‌ی ${world}`,
    loseText: { en: 'Out of turns', fa: 'نوبت‌ها تمام شد!' },
    controls: {
      en: 'Flip: tap a card · Keyboard: arrows move, Enter flips · Mobile: tap',
      fa: 'چرخاندن: کارت را لمس کنید — صفحه‌کلید: جهت‌ها حرکت، اینتر می‌چرخاند — موبایل: لمس',
    },
    allowsTimer: false,
    planNotes: 'difficulty sets the board (easy 3x4 = 6 pairs, normal 4x4 = 8 pairs, hard 4x6 = 12 pairs); levelLength adds turn slack; the turn limit is 2x the pairs + 4 + slack',
    samples: { en: 'A memory card matching game with pairs of glowing runes', fa: 'یک بازی حافظه با کارت‌های جفت و رون‌های درخشان' },
    passMarker: 'SINA_AUTOTEST_PASS genre=memory_pairs',
  },
};

/** Registry entries in registry order. */
export const GENRE_REGISTRY: readonly GenreDefinition[] = GAME_GENRES.map((id) => DEFINITIONS[id]);

export function genreDefinition(id: GameGenre): GenreDefinition {
  return DEFINITIONS[id];
}

export function isGameGenre(value: unknown): value is GameGenre {
  return typeof value === 'string' && (GAME_GENRES as readonly string[]).includes(value);
}

/** Public listing for the API / Studio genre picker (no RegExps or functions). */
export function publicGenreList(): Array<{ id: GameGenre; label: Bilingual; summary: Bilingual; dimension: '2d' | '3d'; orientation: 'landscape' | 'portrait'; controls: Bilingual }> {
  return GENRE_REGISTRY.map((g) => ({ id: g.id, label: g.label, summary: g.summary, dimension: g.dimension, orientation: g.orientation, controls: g.controls }));
}

// ------------------------------------------------------------ detection

/** 3D cue ("3D", "سه بعدی"). With a runner cue it selects runner3d, otherwise arena3d. */
export const THREE_D = /\b3d\b|three[- ]?d|سه\s?\u200C?بعدی|۳\s?بعدی|3\s?بعدی/i;

/**
 * 3D lane runner (Subway Surfers / Temple Run / Pepsiman style feel). Strong
 * cues name it directly; a runner cue plus a 3D cue also selects it.
 */
export const RUNNER3D_STRONG = rx(['lane runner', '\\blanes?\\b', 'subway surf', 'temple run', 'pepsi ?man', '3d runner', 'runner 3d', '3d endless', 'endless 3d',
  fa('لاین'), fa('سه\u200C?مسیر'), fa('سه\\s?خط'), fa('ساب\u200C?وی'), fa('پپسی\u200C?\\s?من')]);

export interface GenreScore { genre: GameGenre; score: number; strong: boolean }

/** Keyword scores of every genre with keywords (strong +3, weak +1), highest first, registry order on ties. */
export function scoreGenres(prompt: string): GenreScore[] {
  const scores: GenreScore[] = [];
  for (const def of GENRE_REGISTRY) {
    if (!def.keywords) continue;
    const strong = def.keywords.strong.test(prompt);
    const score = (strong ? 3 : 0) + (def.keywords.weak?.test(prompt) ? 1 : 0);
    if (score > 0) scores.push({ genre: def.id, score, strong });
  }
  return scores.sort((a, b) => b.score - a.score || GAME_GENRES.indexOf(a.genre) - GAME_GENRES.indexOf(b.genre));
}

/**
 * Keyword genre detection (English + Persian). Negated phrases ("without
 * enemies", "بدون دشمن", "no jumping") are blanked out first and also rule
 * genres out: a game "without enemies" is never a shooter or tower defense.
 * Lane-runner cues pick runner3d; a "3D" cue picks runner3d with a runner cue,
 * keeps a genre that beats the 3D cue (strong keyword), and picks the 3D arena
 * otherwise. Then the genre with the highest keyword score wins; no cue at all
 * → arena3d.
 */
export function detectGenre(prompt: string): GameGenre {
  return genreSignal(prompt).genre;
}

/** The detected genre, how strongly the prompt named it (0 = default) and the genres the prompt rules out. */
export function genreSignal(prompt: string): { genre: GameGenre; score: number; excluded: GameGenre[] } {
  const intent = readPromptIntent(prompt);
  const text = intent.positive;
  const excluded: GameGenre[] = [];
  if (intent.negated.has('enemies') || intent.negated.has('shooting')) excluded.push('topdown_shooter2d', 'tower_defense2d');
  if (intent.negated.has('jumping')) excluded.push('platformer2d');
  const scores = scoreGenres(text).filter((s) => !excluded.includes(s.genre));
  const best = scores[0];
  const runnerCue = scores.some((s) => s.genre === 'runner2d');
  if (RUNNER3D_STRONG.test(text)) return { genre: 'runner3d', score: 3, excluded };
  if (THREE_D.test(text)) {
    if (best && best.strong && DEFINITIONS[best.genre].beats3dCue) return { genre: best.genre, score: best.score, excluded };
    return { genre: runnerCue ? 'runner3d' : 'arena3d', score: 3, excluded };
  }
  if (/\barena\b/i.test(text) && !(best && best.strong)) return { genre: 'arena3d', score: 3, excluded };
  return best ? { genre: best.genre, score: best.score, excluded } : { genre: 'arena3d', score: 0, excluded };
}
