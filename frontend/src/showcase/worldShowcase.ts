/**
 * What each world has already built (owner, 2026-12-21): during the launch
 * campaign every world opens on a gallery of real SINA outputs — gameplay
 * captured from games the builder made, Website Builder sites, Video World
 * keyframes, character sheets, the Persian voice — plus a prompt box that is
 * only a visual: typing is allowed, but sending opens the early-access modal.
 * Nothing here calls a backend. Paths are under frontend/public/.
 */
export type ShowcaseWorld = 'game' | 'web' | 'video' | 'audio' | 'character' | 'threeD' | 'image';
export interface Bi { en: string; fa: string }
export interface ShowcaseItem { kind: 'image' | 'video' | 'audio'; src: string; poster?: string; caption: Bi; wide?: boolean; contain?: boolean }
export interface WorldShowcaseDef { world: ShowcaseWorld; items: ShowcaseItem[]; prompts: Bi[] }

const U = '/brand/universe/';
const S = '/showcase/';
const b = (en: string, fa: string): Bi => ({ en, fa });

export const WORLD_SHOWCASE: Record<ShowcaseWorld, WorldShowcaseDef> = {
  game: {
    world: 'game',
    items: [
      { kind: 'video', src: `${S}game-reel.mp4`, poster: `${S}game-reel.webp`, caption: b('Gameplay reel — every clip is a game the builder made and tested itself', 'نمای بازی — هر نما بازی‌ای است که سازنده خودش ساخته و آزمایش کرده'), wide: true },
      { kind: 'image', src: `${S}game-fight.webp`, caption: b('Neon fighter', 'مبارزهٔ نئونی') },
      { kind: 'image', src: `${S}game-rally.webp`, caption: b('Desert rally', 'رالی بیابانی') },
      { kind: 'image', src: `${S}game-arena.webp`, caption: b('3D collect arena', 'میدان سه‌بعدی جمع‌آوری') },
      { kind: 'image', src: '/stage/game/portal.webp', caption: b('Portal runner', 'دوندهٔ پورتال') },
    ],
    prompts: [
      b('A neon fighting game, two robots, best of three rounds', 'یک بازی مبارزهٔ نئونی، دو ربات، سه راند'),
      b('Desert rally against the clock with drifting', 'رالی بیابانی با زمان و دریفت'),
      b('A tower-defense game in a Persian garden', 'یک بازی دفاع از برج در باغ ایرانی'),
      b('A space runner that gets faster every level', 'دوندهٔ فضایی که هر مرحله سریع‌تر می‌شود'),
    ],
  },
  web: {
    world: 'web',
    items: [
      { kind: 'image', src: `${S}web-saffron-en.webp`, caption: b('Saffron & Sage — a Toronto restaurant site, built end-to-end', 'زعفران و مریم‌گلی — سایت رستورانی در تورنتو، ساخته از صفر تا انتها'), wide: true },
      { kind: 'image', src: `${S}web-parvaz-fa.webp`, caption: b('Parvaz language school, Shiraz — Persian, right-to-left', 'آموزشگاه زبان پرواز، شیراز — فارسی و راست‌به‌چپ'), wide: true },
    ],
    prompts: [
      b('A cosy restaurant site with menu and reservations', 'سایت یک رستوران دنج با منو و رزرو'),
      b('A Persian site for a language school in Shiraz', 'سایت فارسی برای آموزشگاه زبان در شیراز'),
      b('A portfolio for a photographer, dark and minimal', 'نمونه‌کار یک عکاس، تیره و مینیمال'),
      b('A landing page for a new mobile app', 'صفحهٔ معرفی یک اپلیکیشن موبایل تازه'),
    ],
  },
  video: {
    world: 'video',
    items: [
      { kind: 'image', src: `${S}video-chase.webp`, caption: b('Scene 1 — neon chase', 'صحنهٔ ۱ — تعقیب نئونی'), wide: true },
      { kind: 'image', src: `${S}video-titan.webp`, caption: b('Scene 2 — the titan', 'صحنهٔ ۲ — غول'), wide: true },
      { kind: 'image', src: `${S}video-fleet.webp`, caption: b('Scene 3 — the fleet', 'صحنهٔ ۳ — ناوگان') },
      { kind: 'image', src: `${S}video-dunes.webp`, caption: b('Scene 4 — the dunes', 'صحنهٔ ۴ — تپه‌های شنی') },
    ],
    prompts: [
      b('A chase through a neon city at night, rain on the lens', 'تعقیبی در شهر نئونی شبانه، باران روی لنز'),
      b('A giant machine wakes up in the desert', 'یک ماشین غول‌پیکر در بیابان بیدار می‌شود'),
      b('A 30-second trailer for my short film', 'تیزر ۳۰ ثانیه‌ای برای فیلم کوتاهم'),
      b('Sunrise over Tehran, cinematic drone shot', 'طلوع آفتاب بر فراز تهران، نمای سینمایی پهپاد'),
    ],
  },
  character: {
    world: 'character',
    items: [
      { kind: 'image', src: `${U}character-turntable.webp`, caption: b('Character sheet — one hero from every side', 'برگهٔ شخصیت — یک قهرمان از هر زاویه'), wide: true, contain: true },
      { kind: 'image', src: `${U}world-character-stage.webp`, caption: b('On stage', 'روی صحنه') },
      { kind: 'audio', src: `${S}voice-fa-piper.mp3`, poster: `${U}world-character.webp`, caption: b('Her voice — Persian narration by SINA', 'صدای او — روایت فارسی با سینا') },
    ],
    prompts: [
      b('A cyber-armoured heroine with pink hair', 'قهرمانی با زره سایبری و موی صورتی'),
      b('A wise old storyteller from Isfahan', 'قصه‌گوی خردمندی از اصفهان'),
      b('A friendly robot mascot for my brand', 'یک ربات بامزه به‌عنوان نماد برندم'),
    ],
  },
  threeD: {
    world: 'threeD',
    items: [
      { kind: 'image', src: `${U}world-threeD.webp`, caption: b('3D world scene', 'صحنهٔ جهان سه‌بعدی'), wide: true },
      { kind: 'image', src: `${S}game-arena.webp`, caption: b('Generated 3D level, in-engine', 'مرحلهٔ سه‌بعدی ساخته‌شده، داخل موتور') },
      { kind: 'image', src: '/stage/game/portal.webp', caption: b('Portal city, in-engine', 'شهر پورتال، داخل موتور') },
    ],
    prompts: [
      b('A glowing city on a floating island', 'شهری درخشان روی جزیره‌ای معلق'),
      b('A low-poly treasure chest for my game', 'یک صندوق گنج کم‌چندضلعی برای بازی‌ام'),
      b('A futuristic Tehran skyline', 'خط آسمان آینده‌نگرانهٔ تهران'),
    ],
  },
  audio: {
    world: 'audio',
    items: [
      { kind: 'audio', src: `${S}voice-fa-piper.mp3`, poster: `${U}world-audio.webp`, caption: b('Persian narration, generated by SINA', 'روایت فارسی، ساختهٔ سینا'), wide: true },
      { kind: 'audio', src: '/sfx/music-audio.mp3', poster: '/brand/island-audio.webp', caption: b('Ambient loop from the SINA music engine', 'لوپ فضایی از موتور موسیقی سینا') },
    ],
    prompts: [
      b('Calm lo-fi for studying, 90 BPM', 'لوفای آرام برای درس خواندن، ۹۰ ضرب'),
      b('Epic trailer music with drums and choir', 'موسیقی حماسی تیزر با طبل و گروه کر'),
      b('Narrate this paragraph in Persian', 'این پاراگراف را به فارسی روایت کن'),
      b('Retro arcade sound effects pack', 'بستهٔ افکت صوتی آرکید قدیمی'),
    ],
  },
  image: {
    world: 'image',
    items: [
      { kind: 'image', src: '/assets/featured-scifi.jpg', caption: b('Sci-fi scene', 'صحنهٔ علمی‌تخیلی'), wide: true },
      { kind: 'image', src: '/assets/ad-neon-drive.jpg', caption: b('Neon drive', 'رانندگی نئونی') },
      { kind: 'image', src: '/assets/ad-orbit.jpg', caption: b('Orbit', 'مدار') },
      { kind: 'image', src: '/assets/ad-gold-essence.jpg', caption: b('Gold essence', 'جوهر طلایی') },
    ],
    prompts: [
      b('A poster for a night-time film festival', 'پوستر یک جشنوارهٔ فیلم شبانه'),
      b('Concept art: a city built inside a canyon', 'طرح مفهومی: شهری در دل یک دره'),
      b('Product shot of a perfume bottle in gold light', 'عکس محصول از یک شیشهٔ عطر در نور طلایی'),
      b('Persian miniature style, a dragon over the mountains', 'به سبک نگارگری ایرانی، اژدهایی بر فراز کوه‌ها'),
    ],
  },
};

export const pick = (bi: Bi, fa: boolean): string => (fa ? bi.fa : bi.en);
