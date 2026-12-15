/** Strings for the live Hugging Face try-it panels (own i18n namespace "demo-hf"). */
import i18n from '../i18n/config';

export const HF_STRINGS = {
  en: {
    tryLive: 'Try it live (beta)',
    liveBadge: 'Live · free ZeroGPU',
    quotaNote: 'Runs on a free Hugging Face ZeroGPU Space using your own anonymous Hugging Face quota (about 2 GPU-minutes a day). There can be a queue; a sleeping Space takes a minute to wake.',
    connecting: 'Connecting to the Space…',
    running: 'Working on a shared free GPU…',
    close: 'Back',
    retry: 'Try again',
    openSpace: 'Open the Space on Hugging Face',
    image: {
      title: 'Image · Z-Image-Turbo (Apache-2.0)',
      label: 'Describe an image (English or فارسی)',
      placeholder: 'a golden film reel floating in deep space, cinematic',
      go: 'Generate',
      alt: 'Image generated from your prompt',
      seed: 'Seed',
    },
    character: {
      title: '3D · TripoSR (MIT)',
      label: 'Photo of one object',
      useImage: 'Use the image I just generated',
      go: 'Make 3D',
      download: 'Download GLB',
      model: 'Your 3D model',
    },
    fail: {
      quota: 'Your free Hugging Face GPU quota for today is used up. It resets 24 hours after your first use — or sign in on Hugging Face for more. Until then this stays “coming soon”.',
      asleep: 'The Space is asleep, starting or not available right now. Try again in a minute.',
      refused: 'The Space refused this input (safety policy, or no clear object found). Try something else.',
      network: 'Could not reach Hugging Face from this browser.',
      unknown: 'The live demo is not available right now.',
    },
  },
  fa: {
    tryLive: 'امتحان زنده (بتا)',
    liveBadge: 'زنده · ZeroGPU رایگان',
    quotaNote: 'روی یک Space رایگان ZeroGPU در Hugging Face و با سهمیه‌ی ناشناس خود شما (حدود ۲ دقیقه GPU در روز) اجرا می‌شود. ممکن است صف باشد؛ بیدار شدن Space خواب حدود یک دقیقه طول می‌کشد.',
    connecting: 'در حال اتصال به Space…',
    running: 'در حال کار روی GPU رایگان مشترک…',
    close: 'بازگشت',
    retry: 'دوباره',
    openSpace: 'باز کردن Space در Hugging Face',
    image: {
      title: 'تصویر · Z-Image-Turbo (Apache-2.0)',
      label: 'تصویر را توصیف کنید (فارسی یا English)',
      placeholder: 'یک حلقه‌ی فیلم طلایی شناور در فضای عمیق، سینمایی',
      go: 'بساز',
      alt: 'تصویر ساخته‌شده از توضیح شما',
      seed: 'Seed',
    },
    character: {
      title: 'سه‌بعدی · TripoSR (MIT)',
      label: 'عکس یک شیء',
      useImage: 'از تصویری که همین الان ساختم استفاده کن',
      go: 'ساخت سه‌بعدی',
      download: 'دانلود GLB',
      model: 'مدل سه‌بعدی شما',
    },
    fail: {
      quota: 'سهمیه‌ی رایگان GPU شما در Hugging Face برای امروز تمام شده است. ۲۴ ساعت پس از اولین استفاده تازه می‌شود — یا با ورود به Hugging Face سهمیه‌ی بیشتری بگیرید. تا آن موقع این بخش «به‌زودی» می‌ماند.',
      asleep: 'Space در خواب است، در حال راه‌اندازی است یا الان در دسترس نیست. یک دقیقه‌ی دیگر دوباره امتحان کنید.',
      refused: 'Space این ورودی را نپذیرفت (سیاست ایمنی، یا شیء مشخصی پیدا نشد). چیز دیگری امتحان کنید.',
      network: 'از این مرورگر به Hugging Face دسترسی نشد.',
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
