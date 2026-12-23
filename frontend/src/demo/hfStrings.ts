/** Strings for the live Hugging Face try-it panels (own i18n namespace "demo-hf"). */
import i18n from '../i18n/config';

export const HF_STRINGS = {
  en: {
    tryLive: 'Try it live (beta)',
    liveBadge: 'Live · free',
    quotaNote: 'Runs live on a free shared service, with a small daily allowance for your browser. There may be a short queue, and a resting service takes about a minute to wake.',
    connecting: 'Connecting…',
    running: 'Creating…',
    close: 'Back',
    retry: 'Try again',
    openSpace: 'Open the live demo page',
    image: {
      title: 'Image',
      label: 'Describe an image (English or فارسی)',
      placeholder: 'a golden film reel floating in deep space, cinematic',
      go: 'Generate',
      alt: 'Image generated from your prompt',
      seed: 'Seed',
    },
    character: {
      title: '3D',
      label: 'Photo of one object',
      useImage: 'Use the image I just generated',
      go: 'Make 3D',
      download: 'Download GLB',
      model: 'Your 3D model',
    },
    fail: {
      quota: 'Today’s free allowance for this browser is used up. It refreshes within 24 hours of your first try.',
      asleep: 'The live demo is waking up. Please try again in a minute.',
      refused: 'That input could not be used (safety rules, or no clear object). Try something else.',
      network: 'The live demo could not be reached from this browser.',
      unknown: 'The live demo is not available right now.',
    },
  },
  fa: {
    tryLive: 'امتحان زنده (بتا)',
    liveBadge: 'زنده · رایگان',
    quotaNote: 'به‌صورت زنده روی یک سرویس رایگان مشترک اجرا می‌شود و هر مرورگر سهمیهٔ روزانهٔ کوچکی دارد. ممکن است کمی در صف بمانی و بیدار شدن سرویس حدود یک دقیقه طول بکشد.',
    connecting: 'در حال اتصال…',
    running: 'در حال ساخت…',
    close: 'بازگشت',
    retry: 'دوباره',
    openSpace: 'باز کردن صفحهٔ دموی زنده',
    image: {
      title: 'تصویر',
      label: 'تصویر را توصیف کنید (فارسی یا English)',
      placeholder: 'یک حلقه‌ی فیلم طلایی شناور در فضای عمیق، سینمایی',
      go: 'بساز',
      alt: 'تصویر ساخته‌شده از توضیح شما',
      seed: 'Seed',
    },
    character: {
      title: 'سه‌بعدی',
      label: 'عکس یک شیء',
      useImage: 'از تصویری که همین الان ساختم استفاده کن',
      go: 'ساخت سه‌بعدی',
      download: 'دانلود GLB',
      model: 'مدل سه‌بعدی شما',
    },
    fail: {
      quota: 'سهمیهٔ رایگان امروزِ این مرورگر تمام شده است و تا ۲۴ ساعت پس از اولین استفاده تازه می‌شود.',
      asleep: 'دموی زنده در حال بیدار شدن است. یک دقیقهٔ دیگر دوباره امتحان کن.',
      refused: 'این ورودی قابل استفاده نبود (قوانین ایمنی، یا شیء مشخصی پیدا نشد). چیز دیگری امتحان کن.',
      network: 'از این مرورگر به دموی زنده دسترسی نشد.',
      unknown: 'دموی زنده الان در دسترس نیست.',
    },
  },
} as const;

let registered = false;
export function registerHfStrings(): void {
  if (registered) return;
  i18n.addResourceBundle('en', 'demo-hf', HF_STRINGS.en, true, true);
  i18n.addResourceBundle('fa', 'demo-hf', HF_STRINGS.fa, true, true);
  registered = true;
}
