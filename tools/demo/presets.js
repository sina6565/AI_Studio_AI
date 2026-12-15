/*
 * Showcase presets for the public demo. One prompt per "universe", in English and
 * Persian. Each output is produced at build time by the real SINA pipeline
 * (tools/demo/build-demo-content.js); the exact prompt each provider received is
 * kept beside it so the demo can show it.
 */
'use strict';

const PRESETS = [
  {
    id: 'forest',
    label: { en: 'Enchanted forest', fa: 'جنگل جادویی' },
    prompt: {
      en: 'An enchanted forest adventure: a platformer hero collecting golden seeds, with a happy soundtrack',
      fa: 'یک ماجراجویی در جنگل جادویی: قهرمانی که دانه‌های طلایی جمع می‌کند، با موسیقی شاد',
    },
    game: {
      genre: 'platformer2d',
      prompt: { en: 'A mario style platformer in an enchanted forest with 10 golden seeds', fa: 'یک بازی پلتفرمر در جنگل جادویی با ۱۰ دانه طلایی' },
    },
    music: { prompt: 'happy cheerful forest adventure music', seconds: 24 },
    sfx: ['jump sound effect', 'coin pickup sound effect'],
    asset3d: 'a magical tree in an enchanted forest',
    voice: { fa: 'به جنگل جادویی خوش آمدید. دانه‌های طلایی را پیدا کنید و جنگل را دوباره زنده کنید.' },
    site: {
      en: { name: 'Enchanted Forest', tagline: 'A platformer world grown from one sentence', description: 'Run, jump and collect golden seeds in a hand-made forest. Built by SINA AI STUDIO from a single prompt.', kind: 'product', palette: 'midnight' },
      fa: { name: 'جنگل جادویی', tagline: 'دنیای پلتفرمری که از یک جمله رویید', description: 'بدوید، بپرید و دانه‌های طلایی را در جنگلی دست‌ساز جمع کنید. ساخته‌شده با سینا AI استودیو از یک پرامپت.', kind: 'product', palette: 'midnight' },
    },
  },
  {
    id: 'space',
    label: { en: 'Neon space battle', fa: 'نبرد فضایی نئونی' },
    prompt: {
      en: 'A neon space battle: a top-down shooter against alien waves, with an epic score',
      fa: 'یک نبرد فضایی نئونی: تیراندازی از بالا در برابر موج‌های بیگانه، با موسیقی حماسی',
    },
    game: {
      genre: 'topdown_shooter2d',
      prompt: { en: 'A top-down space shooter with alien waves', fa: 'یک بازی تیراندازی فضایی با موج‌های بیگانه' },
    },
    music: { prompt: 'epic heroic space battle music', seconds: 24 },
    sfx: ['laser shoot sound effect', 'explosion sound effect'],
    asset3d: 'a ringed alien planet',
    voice: { fa: 'ناوگان بیگانه نزدیک می‌شود. فرمانده، آماده‌ی نبرد باشید.' },
    site: {
      en: { name: 'Neon Fleet', tagline: 'Defend the galaxy, one wave at a time', description: 'A top-down space shooter with procedural music and sound, generated from one prompt by SINA AI STUDIO.', kind: 'product', palette: 'ocean' },
      fa: { name: 'ناوگان نئون', tagline: 'از کهکشان دفاع کنید، موج به موج', description: 'یک بازی تیراندازی فضایی با موسیقی و صدای رویه‌ای، ساخته‌شده از یک پرامپت با سینا AI استودیو.', kind: 'product', palette: 'ocean' },
    },
  },
  {
    id: 'desert',
    label: { en: 'Persian desert run', fa: 'دویدن در کویر' },
    prompt: {
      en: 'An endless run across the Persian desert at sunset, jumping over cactus, with a tense beat',
      fa: 'دویدن بی‌پایان در کویر ایران هنگام غروب و پریدن از روی کاکتوس‌ها، با ریتمی پرهیجان',
    },
    game: {
      genre: 'runner2d',
      prompt: { en: 'An endless runner in the desert, jump over cactus', fa: 'یک بازی دونده در کویر، از روی کاکتوس بپر' },
    },
    music: { prompt: 'tense fast chase music in the desert', seconds: 24 },
    sfx: ['jump sound effect', 'hit impact sound effect'],
    asset3d: 'an ancient treasure chest found in the desert',
    voice: { fa: 'خورشید کویر در حال غروب است. بدوید و از روی کاکتوس‌ها بپرید.' },
  },
  {
    id: 'castle',
    label: { en: 'Defend the castle', fa: 'دفاع از قلعه' },
    prompt: {
      en: 'Defend the castle: a tower defense game against goblins, with a dramatic theme',
      fa: 'از قلعه دفاع کن: یک بازی دفاع از برج در برابر گابلین‌ها، با موسیقی دراماتیک',
    },
    game: {
      genre: 'tower_defense2d',
      prompt: { en: 'Goblins attack the forest castle in a tower defense game', fa: 'یک بازی دفاع از برج در جنگل، گابلین‌ها به قلعه حمله می‌کنند' },
    },
    music: { prompt: 'epic dramatic castle siege music', seconds: 24 },
    sfx: ['victory win sound effect', 'click button sound effect'],
    asset3d: 'a stone castle tower',
    voice: { fa: 'گابلین‌ها به دروازه‌ی قلعه رسیده‌اند. برج‌ها را بسازید و از پادشاهی دفاع کنید.' },
  },
  {
    id: 'cafe',
    label: { en: 'Tehran café brand', fa: 'برند کافه‌ی تهرانی' },
    prompt: {
      en: 'A cozy café brand in Tehran: a website, a calm soundtrack and a welcome message',
      fa: 'برند یک کافه‌ی دنج در تهران: وب‌سایت، موسیقی آرام و پیام خوشامد',
    },
    music: { prompt: 'calm relaxing lofi cafe music', seconds: 24 },
    sfx: ['click button sound effect'],
    asset3d: 'a small cozy house',
    voice: { fa: 'به کافه‌ی ما در تهران خوش آمدید. یک فنجان چای و کمی آرامش در انتظار شماست.' },
    site: {
      en: { name: 'Cafe Nastaran', tagline: 'A cozy corner of Tehran', description: 'Fresh tea, slow coffee and quiet music in the heart of Tehran. A website generated by SINA AI STUDIO from one prompt.', kind: 'business', palette: 'light' },
      fa: { name: 'کافه نسترن', tagline: 'گوشه‌ای دنج در تهران', description: 'چای تازه، قهوه‌ی آرام و موسیقی ملایم در قلب تهران. وب‌سایتی که سینا AI استودیو از یک پرامپت ساخت.', kind: 'business', palette: 'light' },
    },
  },
  {
    id: 'robot',
    label: { en: 'Friendly robot hero', fa: 'قهرمان رباتی' },
    prompt: {
      en: 'A friendly robot hero for a sci-fi universe: a 3D model, a spooky-calm theme and a voice line',
      fa: 'یک قهرمان رباتیِ مهربان برای دنیای علمی‌تخیلی: مدل سه‌بعدی، موسیقی مرموز و یک جمله‌ی صوتی',
    },
    music: { prompt: 'spooky mysterious sci-fi ambience', seconds: 24 },
    sfx: ['laser shoot sound effect'],
    asset3d: 'a friendly little robot',
    voice: { fa: 'سلام! من ربات سینا هستم. بیایید با هم یک دنیای تازه بسازیم.' },
  },
];

module.exports = { PRESETS };
