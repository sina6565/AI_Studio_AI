// Website Builder showcase fixtures: a mock text provider that returns a fixed
// plan and hand-written pages using the full design-system vocabulary (hero
// variants, bento, logos, stats, testimonials, pricing, FAQ, CTA, gallery,
// team, blog list, contact form and OpenStreetMap section), in English and
// Persian. No network, no AI. Used by the Chromium E2E and screenshot run and
// by backend tests. CommonJS so plain Node and Jest can both load it.
'use strict';

const SECTIONS_EN = ['hero', 'logos', 'bento', 'stats', 'testimonials', 'pricing', 'faq', 'cta'];

function planFor(lang, theme) {
  if (lang === 'fa') {
    return {
      siteName: 'کافه نور',
      tagline: 'قهوه‌ی تازه‌برشته و صبحانه‌ی آرام، روی بام شیراز',
      description: 'کافه‌ای کوچک روی بام، با دانه‌های تک‌خاستگاه، صبحانه‌ی تازه و موسیقی زنده‌ی جمعه‌ها.',
      language: 'fa',
      palette: { primary: '#0f766e', accent: '#b45309', background: '#fbfaf7', surface: '#ffffff', text: '#1b1f24' },
      fontStyle: 'sans',
      imageQueries: ['rooftop cafe', 'coffee latte art', 'breakfast table'],
      pages: [
        { id: 'home', title: 'خانه', path: '/', purpose: 'معرفی', sections: SECTIONS_EN.map((kind) => ({ id: kind, kind, heading: kind, summary: '', components: [] })) },
        { id: 'menu', title: 'منو', path: '/menu', purpose: 'منو', sections: [{ id: 'menu', kind: 'menu', heading: 'منو', summary: '', components: [] }, { id: 'gallery', kind: 'gallery', heading: 'گالری', summary: '', components: [] }] },
        { id: 'blog', title: 'مجله', path: '/blog', purpose: 'نوشته‌ها', sections: [{ id: 'blog', kind: 'blog', heading: 'مجله', summary: '', components: [] }, { id: 'team', kind: 'team', heading: 'تیم', summary: '', components: [] }] },
        { id: 'contact', title: 'تماس', path: '/contact', purpose: 'تماس', sections: [{ id: 'contact', kind: 'contact', heading: 'تماس', summary: '', components: [] }] },
      ],
      features: ['منوی موبایل', 'فرم تماس', 'نقشه'],
      ...(theme ? { theme } : {}),
    };
  }
  return {
    siteName: 'Lumen Roasters',
    tagline: 'Single-origin coffee, roasted every Tuesday in Portland',
    description: 'A small-batch roastery and café shipping fresh beans across the US since 2016.',
    language: 'en',
    palette: { primary: '#6d28d9', accent: '#f43f5e', background: '#ffffff', surface: '#f5f3ff', text: '#0f0a1f' },
    fontStyle: 'sans',
    imageQueries: ['coffee roastery', 'coffee beans', 'barista pouring coffee'],
    pages: [
      { id: 'home', title: 'Home', path: '/', purpose: 'Welcome', sections: SECTIONS_EN.map((kind) => ({ id: kind, kind, heading: kind, summary: '', components: [] })) },
      { id: 'menu', title: 'Menu', path: '/menu', purpose: 'Drinks and beans', sections: [{ id: 'menu', kind: 'menu', heading: 'Menu', summary: '', components: [] }, { id: 'gallery', kind: 'gallery', heading: 'Gallery', summary: '', components: [] }] },
      { id: 'blog', title: 'Journal', path: '/blog', purpose: 'Stories', sections: [{ id: 'blog', kind: 'blog', heading: 'Journal', summary: '', components: [] }, { id: 'team', kind: 'team', heading: 'Team', summary: '', components: [] }] },
      { id: 'contact', title: 'Visit', path: '/contact', purpose: 'Contact', sections: [{ id: 'contact', kind: 'contact', heading: 'Visit', summary: '', components: [] }] },
    ],
    features: ['mobile menu', 'contact form', 'map'],
    ...(theme ? { theme } : {}),
  };
}

const T = {
  en: {
    eyebrow: 'Roasted Tuesday · shipped Wednesday',
    title: 'Coffee that tastes like where it grew',
    subtitle: 'Single-origin beans from 14 partner farms, roasted in small batches in Portland and at your door within 48 hours.',
    primary: 'Shop the beans', secondary: 'See the menu',
    proof: '4.9 from 2,300 reviews',
    trusted: 'Poured at the cafés you already love',
    logos: ['Northside', 'Harbor & Co', 'Fieldnote', 'Kettle Club', 'Ostra', 'Bloom Bar'],
    bentoTitle: 'Why people stay with us', bentoLead: 'Everything we do is built around freshness and fair prices for farmers.',
    bento: [
      ['Roasted to order', 'Every bag is roasted after you order, never from a warehouse shelf.'],
      ['Direct trade', 'We pay farmers 2.3× the fair-trade minimum.', 'leaf'],
      ['48h delivery', 'Free shipping over $35 anywhere in the US.', 'truck'],
      ['Brew guides', 'Step-by-step recipes for V60, AeroPress and espresso.', 'book-open'],
      ['Pause anytime', 'Subscriptions you can skip, swap or cancel in one tap.', 'clock'],
    ],
    stats: [['14', 'partner farms'], ['48h', 'roast to door'], ['2.3×', 'fair-trade price'], ['31k', 'cups a month']],
    testimonialsTitle: 'Loved by home baristas',
    testimonials: [
      ['The Ethiopia Guji is the best filter coffee I have had outside a café.', 'Maya R.', 'Home brewer, Seattle'],
      ['Fresh every single time. The subscription pause button saved my summer.', 'Daniel K.', 'Subscriber since 2021'],
      ['We switched our whole café to Lumen. Customers noticed in a week.', 'Priya S.', 'Owner, Fieldnote Café'],
    ],
    pricingTitle: 'Simple subscriptions', pricingLead: 'Fresh beans on your schedule. Skip or cancel anytime.',
    plans: [
      ['Taster', '$14', '/ bag', ['250 g single origin', 'Every 2 or 4 weeks', 'Free brew guide']],
      ['Daily', '$26', '/ month', ['2 × 250 g bags', 'Roaster’s choice rotation', 'Free shipping', '10% off the café menu']],
      ['Café', '$89', '/ month', ['5 kg wholesale', 'Barista training call', 'Priority roast slot']],
    ],
    popular: 'Most popular', choose: 'Choose plan',
    faqTitle: 'Questions, answered',
    faq: [
      ['How fresh is the coffee?', 'We roast on Tuesdays and ship on Wednesdays, so beans arrive 1–3 days after roasting.'],
      ['Can I change my grind?', 'Yes. Pick whole bean or one of five grind sizes for each delivery.'],
      ['Do you ship outside the US?', 'Not yet. Canada is planned for spring.'],
      ['Is the packaging recyclable?', 'Our bags are home-compostable and the labels are paper.'],
    ],
    ctaTitle: 'Your first bag is on us', ctaText: 'Start any subscription this month and we will add a free 250 g bag of our seasonal blend.', ctaButton: 'Claim the free bag',
    menuTitle: 'Café menu', menuLead: 'Served at our Alberta Street café, 7am to 4pm.',
    menu: [['Espresso bar', [['Espresso', '$3.50', 'Seasonal blend, 18 g in, 36 g out'], ['Flat white', '$4.75', 'Double shot, silky whole milk'], ['Cortado', '$4.25', 'Equal parts espresso and milk']]],
      ['Slow bar', [['V60 pour-over', '$5.50', 'Rotating single origin'], ['Cold brew', '$5.00', '18-hour steep, served on ice'], ['Tasting flight', '$9.00', 'Three origins side by side']]]],
    galleryTitle: 'Inside the roastery', gallery: ['Green beans from Huila', 'The 1962 Probat roaster', 'Cupping on Mondays', 'Our Alberta St café', 'Latte art class', 'Packing day'],
    blogTitle: 'From the journal', blog: [['Dec 12, 2026', '6 min read', 'A week on a Guji washing station', 'What we learned about fermentation and patience in southern Ethiopia.'], ['Nov 28, 2026', '4 min read', 'Dialing in espresso at home', 'Five small changes that make a bigger difference than a new grinder.'], ['Nov 3, 2026', '3 min read', 'Why we roast on Tuesdays', 'A short history of our weekly rhythm and why it keeps beans fresh.']],
    readMore: 'Read more',
    teamTitle: 'The people behind the roast', team: [['Ana Torres', 'Head roaster'], ['Ben Okafor', 'Green coffee buyer'], ['Lea Moreau', 'Café manager'], ['Sam Patel', 'Customer care']],
    contactTitle: 'Visit the roastery', address: '2140 NE Alberta St, Portland, OR 97211', phone: '(503) 555-0142', email: 'hello@lumenroasters.example', hours: 'Mon–Sat 7am–4pm',
    name: 'Name', emailLabel: 'Email', message: 'Message', send: 'Send message', thanks: 'Thanks! We will reply within one working day.',
  },
  fa: {
    eyebrow: 'برشته‌شده‌ی امروز، دم‌شده‌ی همین حالا',
    title: 'قهوه‌ای که طعم سرزمینش را دارد',
    subtitle: 'دانه‌های تک‌خاستگاه از چهارده مزرعه‌ی همکار، برشته در دسته‌های کوچک، روی بامی آرام در قلب شیراز.',
    primary: 'رزرو میز', secondary: 'دیدن منو',
    proof: 'امتیاز ۴٫۹ از ۲٬۳۰۰ نظر',
    trusted: 'همراه کافه‌ها و رستوران‌های محبوب شهر',
    logos: ['ارگ', 'نارنجستان', 'باغ ارم', 'سرو', 'چهل‌مقام', 'زندیه'],
    bentoTitle: 'چرا مهمان‌ها برمی‌گردند', bentoLead: 'هر چیزی که می‌سازیم برای تازگی و احترام به کشاورز است.',
    bento: [
      ['برشته‌کاری هفتگی', 'هر هفته فقط به اندازه‌ی نیاز برشته می‌کنیم؛ هیچ دانه‌ای در انبار نمی‌ماند.'],
      ['تجارت مستقیم', 'به کشاورزان بیش از دو برابر نرخ تجارت منصفانه می‌پردازیم.', 'leaf'],
      ['ارسال در ۴۸ ساعت', 'ارسال رایگان برای خریدهای بالای یک میلیون تومان.', 'truck'],
      ['راهنمای دم‌آوری', 'دستور قدم‌به‌قدم برای وی‌شصت، ایروپرس و اسپرسو.', 'book-open'],
      ['جمعه‌ها موسیقی زنده', 'از ساعت ۱۸ با ساز و آواز، روی بام.', 'music'],
    ],
    stats: [['۱۴', 'مزرعه‌ی همکار'], ['۴۸ ساعت', 'از برشته تا درِ خانه'], ['۲٫۳×', 'قیمت منصفانه'], ['۳۱ هزار', 'فنجان در ماه']],
    testimonialsTitle: 'از زبان مهمان‌ها',
    testimonials: [
      ['قهوه‌ی اتیوپی‌شان بهترین دمی است که بیرون از خانه نوشیده‌ام.', 'مریم رضایی', 'معمار، شیراز'],
      ['صبحانه‌ی جمعه روی بام، با آن نور صبح، عادت هفتگی ما شده.', 'دانیال کریمی', 'مهمان همیشگی'],
      ['همه‌ی دانه‌های کافه‌مان را از نور می‌گیریم؛ مشتری‌ها فرقش را فهمیدند.', 'پریا سلطانی', 'مدیر کافه نارنجستان'],
    ],
    pricingTitle: 'اشتراک قهوه', pricingLead: 'دانه‌ی تازه، با برنامه‌ی خودتان. هر زمان خواستید متوقف کنید.',
    plans: [
      ['چشیدن', '۳۹۰ هزار', '/ بسته', ['۲۵۰ گرم تک‌خاستگاه', 'هر دو یا چهار هفته', 'راهنمای دم‌آوری رایگان']],
      ['روزانه', '۷۲۰ هزار', '/ ماه', ['دو بسته‌ی ۲۵۰ گرمی', 'انتخاب برشته‌کار', 'ارسال رایگان', '۱۰٪ تخفیف منوی کافه']],
      ['کافه', '۲٫۴ میلیون', '/ ماه', ['۵ کیلو عمده', 'جلسه‌ی آموزش باریستا', 'نوبت برشته‌ی ویژه']],
    ],
    popular: 'محبوب‌ترین', choose: 'انتخاب طرح',
    faqTitle: 'پرسش‌های پرتکرار',
    faq: [
      ['قهوه چقدر تازه است؟', 'سه‌شنبه‌ها برشته می‌کنیم و چهارشنبه‌ها ارسال؛ دانه‌ها یک تا سه روز بعد از برشته‌شدن می‌رسند.'],
      ['می‌توانم درجه‌ی آسیاب را انتخاب کنم؟', 'بله؛ دانه‌ی کامل یا یکی از پنج درجه‌ی آسیاب برای هر ارسال.'],
      ['برای رزرو میز چه کنم؟', 'از صفحه‌ی تماس پیام بدهید یا با شماره‌ی کافه تماس بگیرید.'],
      ['بسته‌بندی قابل بازیافت است؟', 'کیسه‌ها کمپوست‌شدنی‌اند و برچسب‌ها کاغذی.'],
    ],
    ctaTitle: 'اولین بسته مهمان ما', ctaText: 'این ماه هر اشتراکی را شروع کنید، یک بسته‌ی ۲۵۰ گرمی از ترکیب فصل هدیه می‌گیرید.', ctaButton: 'دریافت بسته‌ی هدیه',
    menuTitle: 'منوی کافه', menuLead: 'روی بام، هر روز از ۸ صبح تا ۱۱ شب.',
    menu: [['بار اسپرسو', [['اسپرسو', '۹۵ هزار', 'ترکیب فصل، دوبل'], ['فلت‌وایت', '۱۴۵ هزار', 'شیر مخملی، دو شات'], ['کورتادو', '۱۳۰ هزار', 'اسپرسو و شیر به یک اندازه']]],
      ['بار دمی', [['وی‌شصت', '۱۶۰ هزار', 'تک‌خاستگاه چرخشی'], ['کلدبرو', '۱۵۰ هزار', 'هجده ساعت دم، روی یخ'], ['سینی چشیدن', '۲۶۰ هزار', 'سه خاستگاه کنار هم']]]],
    galleryTitle: 'گوشه‌هایی از نور', gallery: ['بام در غروب', 'دستگاه برشته‌کاری', 'کاپینگ دوشنبه‌ها', 'صبحانه‌ی شیرازی', 'کلاس لاته‌آرت', 'جمعه‌ی موسیقی'],
    blogTitle: 'مجله‌ی نور', blog: [['۲۱ آذر ۱۴۰۵', '۶ دقیقه', 'یک هفته در ایستگاه شست‌وشوی گوجی', 'آنچه از تخمیر و صبر در جنوب اتیوپی یاد گرفتیم.'], ['۷ آذر ۱۴۰۵', '۴ دقیقه', 'تنظیم اسپرسو در خانه', 'پنج تغییر کوچک که از یک آسیاب تازه مهم‌ترند.'], ['۱۲ آبان ۱۴۰۵', '۳ دقیقه', 'چرا سه‌شنبه‌ها برشته می‌کنیم', 'داستان کوتاه ریتم هفتگی ما و تازگی دانه‌ها.']],
    readMore: 'ادامه‌ی مطلب',
    teamTitle: 'آدم‌های پشت فنجان', team: [['آناهیتا ترابی', 'برشته‌کار ارشد'], ['بهراد افشار', 'خریدار دانه'], ['لیلا مرادی', 'مدیر کافه'], ['سامان پاکزاد', 'پاسخ‌گویی']],
    contactTitle: 'به ما سر بزنید', address: 'شیراز، خیابان زند، کوچه‌ی ۱۲، طبقه‌ی بام', phone: '۰۷۱-۳۲۲۲۰۱۴۲', email: 'hello@cafenoor.example', hours: 'هر روز ۸ صبح تا ۱۱ شب',
    name: 'نام', emailLabel: 'ایمیل', message: 'پیام', send: 'ارسال پیام', thanks: 'ممنون! تا یک روز کاری پاسخ می‌دهیم.',
  },
};

const j = (value) => JSON.stringify(value);

function hero(t, variant) {
  const copy = `<div className="hero-copy">
          <span className="eyebrow"><Icon name="sparkles" /> {${j(t.eyebrow)}}</span>
          <h1 className="hero-title">{${j(t.title)}}</h1>
          <p className="hero-subtitle">{${j(t.subtitle)}}</p>
          <div className="hero-actions">
            <a className="btn btn-primary" href="#pricing">{${j(t.primary)}} <Icon name="arrow-right" /></a>
            <Link className="btn btn-outline" to="/menu">{${j(t.secondary)}}</Link>
          </div>
          <p className="hero-proof"><Icon name="star" /> {${j(t.proof)}}</p>
        </div>`;
  if (variant === 'image') {
    return `<section className="section hero hero-image">
        <div className="hero-media"><Placeholder kind="hero" label={${j(t.title)}} /></div>
        ${copy}
      </section>`;
  }
  if (variant === 'centered') {
    return `<section className="section hero hero-centered">
        ${copy}
        <div className="hero-media"><Placeholder kind="hero" label={${j(t.title)}} /></div>
      </section>`;
  }
  return `<section className="section hero hero-split">
        <div className="split">
        ${copy}
        <Placeholder kind="hero" label={${j(t.title)}} />
        </div>
      </section>`;
}

function homePage(t, variant) {
  return `import { Link } from 'react-router-dom';
import Placeholder from '../components/Placeholder';
import Icon from '../components/Icon';

const logos = ${j(t.logos)};
const bento = ${j(t.bento)};
const stats = ${j(t.stats)};
const testimonials = ${j(t.testimonials)};
const plans = ${j(t.plans)} as [string, string, string, string[]][];
const faq = ${j(t.faq)};

export default function HomePage() {
  return (
    <>
      ${hero(t, variant)}
      <section className="section">
        <p className="muted" style={{ textAlign: 'center' }}>{${j(t.trusted)}}</p>
        <div className="logos">{logos.map((name) => <span key={name} className="logo-word">{name}</span>)}</div>
      </section>
      <section className="section">
        <h2 className="section-title">{${j(t.bentoTitle)}}</h2>
        <p className="section-lead">{${j(t.bentoLead)}}</p>
        <div className="bento">
          {bento.map(([title, text, icon], index) => (
            <article key={title} className={index === 0 ? 'card bento-item span-2 row-2' : 'card bento-item'}>
              <span className="feature-icon"><Icon name={icon || 'flame'} /></span>
              <h3 className="card-title">{title}</h3>
              <p>{text}</p>
              {index === 0 ? <Placeholder kind="product" label={title} /> : null}
            </article>
          ))}
        </div>
      </section>
      <section className="section">
        <div className="stats-band grid grid-4">
          {stats.map(([value, label]) => <div key={label} className="stat"><strong>{value}</strong><span className="muted">{label}</span></div>)}
        </div>
      </section>
      <section className="section">
        <h2 className="section-title">{${j(t.testimonialsTitle)}}</h2>
        <div className="grid grid-3">
          {testimonials.map(([quote, name, role], index) => (
            <figure key={name} className="testimonial">
              <div className="stars">{[1, 2, 3, 4, 5].map((n) => <Icon key={n} name="star" />)}</div>
              <blockquote>{quote}</blockquote>
              <figcaption><Placeholder kind="avatar" seed={index + 1} /><span><strong>{name}</strong><br />{role}</span></figcaption>
            </figure>
          ))}
        </div>
      </section>
      <section className="section" id="pricing">
        <h2 className="section-title">{${j(t.pricingTitle)}}</h2>
        <p className="section-lead">{${j(t.pricingLead)}}</p>
        <div className="grid grid-3">
          {plans.map(([name, price, period, perks], index) => (
            <article key={name} className={index === 1 ? 'card price-card featured' : 'card price-card'}>
              {index === 1 ? <span className="badge">{${j(t.popular)}}</span> : null}
              <h3 className="card-title">{name}</h3>
              <p className="price">{price} <small>{period}</small></p>
              <ul className="list">{perks.map((perk) => <li key={perk}>{perk}</li>)}</ul>
              <a className={index === 1 ? 'btn btn-primary btn-block' : 'btn btn-outline btn-block'} href="#pricing">{${j(t.choose)}}</a>
            </article>
          ))}
        </div>
      </section>
      <section className="section">
        <h2 className="section-title">{${j(t.faqTitle)}}</h2>
        <div className="faq">
          {faq.map(([question, answer]) => <details key={question} className="faq-item"><summary>{question}</summary><p>{answer}</p></details>)}
        </div>
      </section>
      <section className="section">
        <div className="cta">
          <h2 className="section-title">{${j(t.ctaTitle)}}</h2>
          <p>{${j(t.ctaText)}}</p>
          <div className="hero-actions"><Link className="btn btn-primary" to="/contact">{${j(t.ctaButton)}}</Link></div>
        </div>
      </section>
    </>
  );
}
`;
}

function menuPage(t) {
  return `import Placeholder from '../components/Placeholder';

const menu = ${j(t.menu)} as [string, string[][]][];
const gallery = ${j(t.gallery)};

export default function MenuPage() {
  return (
    <>
      <section className="section">
        <h1 className="section-title">{${j(t.menuTitle)}}</h1>
        <p className="section-lead">{${j(t.menuLead)}}</p>
        <div className="grid grid-2">
          {menu.map(([category, items]) => (
            <article key={category} className="card">
              <h2 className="card-title">{category}</h2>
              <ul className="menu-list">
                {items.map(([dish, price, note]) => (
                  <li key={dish}><div className="menu-item"><span>{dish}</span><span className="menu-dots" /><span>{price}</span></div><span className="muted">{note}</span></li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>
      <section className="section">
        <h2 className="section-title">{${j(t.galleryTitle)}}</h2>
        <div className="gallery">
          {gallery.map((caption, index) => (
            <figure key={caption} className="gallery-item"><Placeholder kind="gallery" seed={index + 1} label={caption} /><figcaption>{caption}</figcaption></figure>
          ))}
        </div>
      </section>
    </>
  );
}
`;
}

function blogPage(t) {
  return `import { Link } from 'react-router-dom';
import Placeholder from '../components/Placeholder';
import Icon from '../components/Icon';

const posts = ${j(t.blog)};
const team = ${j(t.team)};

export default function BlogPage() {
  return (
    <>
      <section className="section">
        <h1 className="section-title">{${j(t.blogTitle)}}</h1>
        <div className="grid grid-3">
          {posts.map(([date, read, title, excerpt], index) => (
            <article key={title} className="card post-card">
              <Placeholder kind="gallery" seed={index + 3} />
              <p className="post-meta">{date} · {read}</p>
              <h2 className="card-title">{title}</h2>
              <p>{excerpt}</p>
              <Link to="/blog">{${j(t.readMore)}} <Icon name="arrow-right" /></Link>
            </article>
          ))}
        </div>
      </section>
      <section className="section">
        <h2 className="section-title">{${j(t.teamTitle)}}</h2>
        <div className="grid grid-4">
          {team.map(([name, role], index) => (
            <article key={name} className="card team-card"><Placeholder kind="avatar" seed={index + 1} /><h3 className="card-title">{name}</h3><p>{role}</p></article>
          ))}
        </div>
      </section>
    </>
  );
}
`;
}

function contactPage(t) {
  return `import { useState } from 'react';
import type { FormEvent } from 'react';
import Icon from '../components/Icon';
import MapEmbed from '../components/MapEmbed';

export default function ContactPage() {
  const [sent, setSent] = useState(false);
  const onSubmit = (event: FormEvent) => { event.preventDefault(); setSent(true); };
  return (
    <section className="section">
      <h1 className="section-title">{${j(t.contactTitle)}}</h1>
      <div className="split">
        <div>
          <ul className="contact-list">
            <li><Icon name="map-pin" /><span>{${j(t.address)}}</span></li>
            <li><Icon name="phone" /><span>{${j(t.phone)}}</span></li>
            <li><Icon name="mail" /><span>{${j(t.email)}}</span></li>
            <li><Icon name="clock" /><span>{${j(t.hours)}}</span></li>
          </ul>
          <MapEmbed label={${j(t.address)}} />
        </div>
        <form className="form" onSubmit={onSubmit}>
          <label className="field">{${j(t.name)}}<input name="name" required /></label>
          <label className="field">{${j(t.emailLabel)}}<input name="email" type="email" required /></label>
          <label className="field">{${j(t.message)}}<textarea name="message" required /></label>
          <button className="btn btn-primary" type="submit">{${j(t.send)}}</button>
          {sent ? <p role="status">{${j(t.thanks)}}</p> : null}
        </form>
      </div>
    </section>
  );
}
`;
}

function showcasePages(lang, variant) {
  const t = T[lang];
  return {
    HomePage: homePage(t, variant || 'split'),
    MenuPage: menuPage(t),
    BlogPage: blogPage(t),
    ContactPage: contactPage(t),
  };
}

/**
 * A TextGenerate-compatible function: returns the plan for planner calls and
 * the hand-written page for page calls. `variant` picks the hero markup.
 */
function createShowcaseGenerate(lang, options = {}) {
  const pages = showcasePages(lang, options.heroVariant);
  const calls = [];
  const generate = async ({ system, prompt }) => {
    if (system.includes('planning a small multi-page')) {
      calls.push('plan');
      return JSON.stringify(planFor(lang));
    }
    const match = prompt.match(/default-exports `function (\w+)\(\)`/);
    if (match && pages[match[1]]) {
      calls.push('page:' + match[1]);
      return JSON.stringify({ files: [{ path: `src/pages/${match[1]}.tsx`, content: pages[match[1]] }] });
    }
    calls.push('unknown');
    throw new Error('showcase mock: unexpected prompt');
  };
  return { generate, calls };
}

module.exports = { planFor, showcasePages, createShowcaseGenerate };
