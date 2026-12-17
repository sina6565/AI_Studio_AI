/**
 * Demo-only strings, registered as their own i18n namespace ("demo") so the
 * app's shared locale files stay untouched.
 */
import i18n from '../i18n/config';

export const DEMO_STRINGS = {
  en: {
    ribbon: 'Public demo · Preview',
    ribbonNote: 'Not the full product: outputs were generated in advance by SINA’s own pipeline.',
    tryDemo: 'Try the demo',
    back: 'Back to the universe',
    heroKicker: 'SINA AI STUDIO · Live preview',
    heroTitle: 'From a single idea to an entire universe',
    heroLead: 'One prompt becomes a game, music, sound, a 3D asset, a voice and a website. Pick an idea below and watch the studio build its universe.',
    promptLabel: 'Your idea',
    presetsLabel: 'Try one of these ideas',
    create: 'Create universe',
    creating: 'Building…',
    replayNote: 'This preview replays outputs that SINA generated from these exact prompts at build time, on a CPU, with no paid service.',
    pipeline: 'Studio pipeline',
    steps: {
      plan: 'Planner', game: 'Godot game', music: 'Music', sfx: 'Sound FX', model: '3D asset', voice: 'Persian voice', site: 'Website',
    },
    outputs: 'Your universe',
    game: {
      title: 'Playable game', play: 'Play in browser', loading: 'Loading engine…',
      note: 'Godot 4 web export · single-threaded · runs on any static host',
      controls: 'Keyboard / touch controls are shown in-game. Click the game first to focus it.',
      selfTest: 'Self-test passed', soak: 'Soak test clean', none: 'This idea does not include a game.',
      fullscreen: 'Open full screen',
    },
    music: { title: 'Original soundtrack', mood: 'Mood', bpm: 'BPM', play: 'Play', pause: 'Pause' },
    sfx: { title: 'Sound effects' },
    model: { title: '3D asset (GLB)', drag: 'Drag to orbit', triangles: 'triangles', download: 'Download GLB' },
    voice: { title: 'Persian voice', unavailable: 'Voice was not available on this build machine.' },
    site: { title: 'Generated website', open: 'Open website', none: 'This idea does not include a website.', engine: 'Template engine — AI copywriting needs a text model (connected in the full product).' },
    plan: {
      title: 'Studio plan', genre: 'Game genre', mood: 'Music mood', kind: '3D asset', languages: 'Languages',
      honest: 'Planned by SINA’s deterministic planners. Long-form text (stories, copy) is written by a language model in the full product and is not part of this static preview.',
    },
    soon: {
      title: 'In the full studio', badge: 'Needs a live model / GPU',
      lead: 'These need a live AI model or a GPU, which a static preview cannot run. Instead of showing fake results, here is how each one is built into the platform.',
      image: { name: 'Image', arch: 'Image provider pool (live, keyed providers at runtime) · planned: a self-hosted open-licence GPU model such as Z-Image-Turbo (Apache-2.0).' },
      video: { name: 'Video', arch: 'VIDEO world in the full studio: story → storyboard → keyframes (image route) → render · the final clip needs an open-weights video model on a self-hosted GPU, after licence review and hosting approval.' },
      character: { name: '3D character', arch: 'CHARACTER world in the full studio: portrait, voice and character sheet · image → 3D GPU worker adapter (built, off by default; TripoSR, MIT) and auto-rigging need a hosted GPU. Today’s CPU fallback is the procedural 3D asset above.' },
    },
    provenance: 'Provenance',
    provider: 'Provider',
    buildTime: 'Build time',
    prompt: 'Prompt',
    licence: 'Licence',
    generatedAt: 'Generated',
    footerTitle: 'What you are looking at',
    footer1: 'Every game, sound, 3D model, voice line and website on this page was produced by SINA AI STUDIO’s own open-source pipeline in GitHub Actions, from the prompts shown, with no paid API.',
    footer2: 'This is a preview for demonstration only. It is not release-ready and does not include sign-in, credits or saving.',
    credits: 'Credits & licences',
    creditsBody: 'Godot Engine (MIT) · three.js (MIT) · Vazirmatn (OFL-1.1) · Piper TTS (GPL-3.0, run as a separate program) with the fa_IR-amir-medium voice (CC0, see docs/TTS_PIPER.md) · SINA procedural audio, sprites and 3D geometry (original SINA code).',
    errorTitle: 'The demo content could not be loaded',
    errorBody: 'Please refresh the page. If it keeps happening, the latest build may still be deploying.',
    sourceCode: 'Source on GitHub',
  },
  fa: {
    ribbon: 'دموی عمومی · پیش‌نمایش',
    ribbonNote: 'نسخه‌ی کامل محصول نیست: خروجی‌ها از قبل با خط تولید خود سینا ساخته شده‌اند.',
    tryDemo: 'دمو را امتحان کنید',
    back: 'بازگشت به جهان',
    heroKicker: 'سینا AI استودیو · پیش‌نمایش زنده',
    heroTitle: 'از یک ایده تا یک جهان کامل',
    heroLead: 'یک پرامپت به بازی، موسیقی، جلوه‌ی صوتی، مدل سه‌بعدی، صدا و وب‌سایت تبدیل می‌شود. یکی از ایده‌های زیر را انتخاب کنید و ببینید استودیو جهانش را چطور می‌سازد.',
    promptLabel: 'ایده‌ی شما',
    presetsLabel: 'یکی از این ایده‌ها را امتحان کنید',
    create: 'جهان را بساز',
    creating: 'در حال ساخت…',
    replayNote: 'این پیش‌نمایش خروجی‌هایی را نشان می‌دهد که سینا از همین پرامپت‌ها، هنگام ساخت سایت، روی CPU و بدون هیچ سرویس پولی تولید کرده است.',
    pipeline: 'خط تولید استودیو',
    steps: {
      plan: 'برنامه‌ریز', game: 'بازی Godot', music: 'موسیقی', sfx: 'جلوه‌ی صوتی', model: 'مدل سه‌بعدی', voice: 'صدای فارسی', site: 'وب‌سایت',
    },
    outputs: 'جهان شما',
    game: {
      title: 'بازی قابل اجرا', play: 'اجرا در مرورگر', loading: 'در حال بارگذاری موتور…',
      note: 'خروجی وب Godot 4 · تک‌رشته‌ای · روی هر میزبان ایستا اجرا می‌شود',
      controls: 'راهنمای صفحه‌کلید و لمس داخل بازی نمایش داده می‌شود. اول روی بازی کلیک کنید.',
      selfTest: 'آزمون خودکار موفق', soak: 'آزمون پایداری بدون خطا', none: 'این ایده بازی ندارد.',
      fullscreen: 'باز کردن تمام‌صفحه',
    },
    music: { title: 'موسیقی اختصاصی', mood: 'حال‌وهوا', bpm: 'ضرب در دقیقه', play: 'پخش', pause: 'توقف' },
    sfx: { title: 'جلوه‌های صوتی' },
    model: { title: 'مدل سه‌بعدی (GLB)', drag: 'برای چرخاندن بکشید', triangles: 'مثلث', download: 'دانلود GLB' },
    voice: { title: 'صدای فارسی', unavailable: 'موتور صدا روی این دستگاه ساخت در دسترس نبود.' },
    site: { title: 'وب‌سایت ساخته‌شده', open: 'باز کردن وب‌سایت', none: 'این ایده وب‌سایت ندارد.', engine: 'موتور قالب — نوشتن متن با هوش مصنوعی به مدل زبانی نیاز دارد (در نسخه‌ی کامل متصل است).' },
    plan: {
      title: 'نقشه‌ی استودیو', genre: 'سبک بازی', mood: 'حال‌وهوای موسیقی', kind: 'مدل سه‌بعدی', languages: 'زبان‌ها',
      honest: 'با برنامه‌ریزهای قطعی سینا طراحی شده است. متن‌های بلند (داستان، متن تبلیغاتی) در نسخه‌ی کامل با مدل زبانی نوشته می‌شوند و در این پیش‌نمایش ایستا نیستند.',
    },
    soon: {
      title: 'در استودیوی کامل', badge: 'نیازمند مدل زنده / GPU',
      lead: 'این بخش‌ها به مدل هوش مصنوعیِ زنده یا GPU نیاز دارند که یک پیش‌نمایش ایستا نمی‌تواند اجرا کند. به‌جای نتیجه‌ی ساختگی، این‌جا نشان می‌دهیم هر کدام چطور در پلتفرم ساخته شده است.',
      image: { name: 'تصویر', arch: 'استخر ارائه‌دهنده‌های تصویر (زنده، با کلید در زمان اجرا) · برنامه: مدل GPU خودمیزبان با مجوز آزاد، مثل Z-Image-Turbo (Apache-2.0).' },
      video: { name: 'ویدئو', arch: 'جهان ویدیو در استودیوی کامل: داستان ← استوری‌بورد ← فریم‌های کلیدی (مسیر تصویر) ← رندر · کلیپ نهایی به مدل ویدئوی وزن‌باز روی GPU خودمیزبان نیاز دارد، پس از بررسی مجوز و تأیید میزبانی.' },
      character: { name: 'شخصیت سه‌بعدی', arch: 'جهان شخصیت در استودیوی کامل: پرتره، صدا و شناسنامه‌ی شخصیت · آداپتور GPU تصویر ← سه‌بعدی (ساخته شده، پیش‌فرض خاموش؛ TripoSR با MIT) و اسکلت‌بندی خودکار به GPU میزبانی‌شده نیاز دارند. جایگزین امروزِ CPU همان مدل سه‌بعدی رویه‌ای بالاست.' },
    },
    provenance: 'منشأ',
    provider: 'ارائه‌دهنده',
    buildTime: 'زمان ساخت',
    prompt: 'پرامپت',
    licence: 'مجوز',
    generatedAt: 'تاریخ تولید',
    footerTitle: 'آنچه می‌بینید',
    footer1: 'همه‌ی بازی‌ها، صداها، مدل‌های سه‌بعدی، جمله‌های صوتی و وب‌سایت‌های این صفحه را خط تولید متن‌باز خود سینا AI استودیو در GitHub Actions، از همین پرامپت‌ها و بدون هیچ API پولی ساخته است.',
    footer2: 'این فقط یک پیش‌نمایش برای نمایش است؛ آماده‌ی انتشار نیست و ورود، اعتبار یا ذخیره ندارد.',
    credits: 'منابع و مجوزها',
    creditsBody: 'Godot Engine (MIT) · three.js (MIT) · Vazirmatn (OFL-1.1) · Piper TTS (GPL-3.0، به‌صورت برنامه‌ی جدا) با صدای fa_IR-amir-medium (CC0؛ docs/TTS_PIPER.md) · صدا، اسپرایت و هندسه‌ی سه‌بعدی رویه‌ای سینا (کد اصلی سینا).',
    errorTitle: 'محتوای دمو بارگذاری نشد',
    errorBody: 'لطفاً صفحه را تازه کنید. اگر تکرار شد، احتمالاً آخرین نسخه هنوز در حال انتشار است.',
    sourceCode: 'کد منبع در GitHub',
  },
} as const;

let registered = false;
export function registerDemoStrings(): void {
  if (registered) return;
  i18n.addResourceBundle('en', 'demo', DEMO_STRINGS.en, true, true);
  i18n.addResourceBundle('fa', 'demo', DEMO_STRINGS.fa, true, true);
  registered = true;
}
