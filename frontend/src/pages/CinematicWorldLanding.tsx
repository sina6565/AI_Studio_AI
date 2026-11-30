import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SportsEsportsIcon from '@mui/icons-material/SportsEsports';
import WebIcon from '@mui/icons-material/Web';
import MovieCreationIcon from '@mui/icons-material/MovieCreation';
import MusicNoteIcon from '@mui/icons-material/MusicNote';
import PersonIcon from '@mui/icons-material/Person';
import ViewInArIcon from '@mui/icons-material/ViewInAr';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import LanguageRoundedIcon from '@mui/icons-material/LanguageRounded';
import RocketLaunchRoundedIcon from '@mui/icons-material/RocketLaunchRounded';
import './CinematicWorldLanding.css';
import apiClient from '../services/api';
import { useUniverseStore } from '../components/universe/universeStore';

const HeroScene = React.lazy(() => import('@/components/universe/HeroScene'));
const WORLDS = [
  { key: 'games', icon: SportsEsportsIcon, color: '#ffac48', prompt: 'Create a 2D adventure game set on floating islands. The player explores ancient ruins and collects glowing crystals.' },
  { key: 'web', icon: WebIcon, color: '#56c9ff', prompt: 'Create a responsive website for a creative studio with an introduction, services, portfolio and contact information.' },
  { key: 'video', icon: MovieCreationIcon, color: '#ff715f', prompt: 'Create a cinematic sci-fi video concept about a vast mechanical city at sunset.' },
  { key: 'audio', icon: MusicNoteIcon, color: '#bd83ff', prompt: 'Create an original orchestral electronic soundtrack concept for a space adventure.' },
  { key: 'character', icon: PersonIcon, color: '#ff70bd', prompt: 'Create original AAA-style concept art for a futuristic explorer character with luminous armor.' },
  { key: 'world3d', icon: ViewInArIcon, color: '#69a9ff', prompt: 'Create a 3D environment concept for a futuristic floating city with luminous orbital structures.' },
] as const;

type WorldKey = typeof WORLDS[number]['key'];
type Copy = {
  navHome: string; navWorlds: string; login: string; kicker: string; headline: string; slogan: string;
  description: string; promptHint: string; launch: string; orbitHint: string; selectHint: string;
  back: string; capabilities: string; status: string; betaNote: string; close: string;
  worlds: Record<WorldKey, { name: string; description: string; features: string[]; status: string; action: string }>;
};
const COPY: Record<'en' | 'fa', Copy> = {
  en: {
    navHome: 'SINA UNIVERSE', navWorlds: 'THE SIX WORLDS', login: 'Sign in', kicker: 'A CINEMATIC CREATIVE UNIVERSE', headline: 'ONE IDEA.', slogan: 'AN ENTIRE UNIVERSE.',
    description: 'Enter a world to discover the creative tools and workflows inside it.', promptHint: 'Describe your next idea…', launch: 'Start creating', orbitHint: 'Select a planet to enter its world', selectHint: 'Each planet opens its own creative world.', back: 'Back to the universe', capabilities: 'Inside this world', status: 'Current availability',
    betaNote: 'Private beta preview. Tool availability depends on the configured backend and providers; some flows are still in development.', close: 'Close',
    worlds: {
      games: { name: 'GAME WORLD', description: 'Shape a game idea into a scene or browser prototype.', features: ['Prompt-based 2D game prototype', 'Game concept and scene planning', '3D room preview / UE5 handoff (worker required)'], status: '2D browser prototype; full 3D runtime requires a configured worker.', action: 'Explore game creation' },
      web: { name: 'WEB WORLD', description: 'Create, inspect and refine a standalone website draft.', features: ['Single-page HTML website draft', 'Isolated preview and editable source', 'Download standalone HTML'], status: 'Local template builder; hosted publishing is not connected.', action: 'Open website builder' },
      video: { name: 'VIDEO WORLD', description: 'Explore the video creation workflow.', features: ['Video prompt submission', 'Asynchronous job status', 'Result review when a compatible provider is configured'], status: 'Requires a compatible video provider; availability is not guaranteed.', action: 'Open video studio' },
      audio: { name: 'AUDIO WORLD', description: 'Explore sound and music creation workflows.', features: ['Audio prompt submission', 'Asynchronous job status', 'Result review when a compatible provider is configured'], status: 'Requires a compatible audio provider; availability is not guaranteed.', action: 'Open audio studio' },
      character: { name: 'CHARACTER WORLD', description: 'Create visual concepts for original characters.', features: ['Character concept prompt', 'Image generation job', 'Review the generated image when the provider is available'], status: 'Image generation depends on the configured image provider.', action: 'Create a character concept' },
      world3d: { name: '3D WORLD', description: 'Explore 3D environment concepts and room workflows.', features: ['3D room brief and configuration', 'Preview and build request', 'Worker status and artifact review'], status: 'UE5 preview/build requires an owner-operated worker and runtime verification.', action: 'Enter 3D Game Lab' },
    },
  },
  fa: {
    navHome: 'جهان سینا', navWorlds: 'شش جهان', login: 'ورود', kicker: 'جهان سینمایی آفرینش', headline: 'یک ایده.', slogan: 'یک جهان کامل.',
    description: 'برای دیدن ابزارها و مسیرهای ساخت، وارد یکی از جهان‌ها شو.', promptHint: 'ایده بعدی‌ات را بنویس…', launch: 'شروع آفرینش', orbitHint: 'برای ورود، یک سیاره را انتخاب کن', selectHint: 'هر سیاره دروازهٔ ورود به جهان خلاق خودش است.', back: 'بازگشت به منظومه', capabilities: 'امکانات داخل این جهان', status: 'وضعیت فعلی',
    betaNote: 'پیش‌نمایش بتای خصوصی. در دسترس بودن ابزار به بک‌اند و ارائه‌دهنده‌های پیکربندی‌شده بستگی دارد؛ بعضی مسیرها هنوز در حال توسعه‌اند.', close: 'بستن',
    worlds: {
      games: { name: 'جهان بازی', description: 'ایدهٔ بازی را به صحنه یا نمونهٔ دوبعدی مرورگر تبدیل کن.', features: ['نمونهٔ بازی دوبعدی از پرامپت', 'طراحی مفهوم و صحنه‌های بازی', 'پیش‌نمایش اتاق سه‌بعدی و تحویل UE5 (نیازمند Worker)'], status: 'نمونهٔ دوبعدی مرورگر؛ اجرای کامل سه‌بعدی به Worker پیکربندی‌شده نیاز دارد.', action: 'ورود به ساخت بازی' },
      web: { name: 'جهان وب', description: 'پیش‌نویس وب‌سایت مستقل بساز، ببین و ویرایش کن.', features: ['پیش‌نویس وب‌سایت تک‌صفحه‌ای HTML', 'پیش‌نمایش ایزوله و ویرایش کد', 'دریافت فایل مستقل HTML'], status: 'قالب‌ساز محلی؛ انتشار میزبانی‌شده هنوز متصل نیست.', action: 'ورود به وب‌سایت‌ساز' },
      video: { name: 'جهان ویدئو', description: 'مسیر ساخت ویدئو را بررسی کن.', features: ['ثبت پرامپت ویدئو', 'پیگیری وضعیت کار غیرهم‌زمان', 'بررسی خروجی پس از تنظیم ارائه‌دهنده سازگار'], status: 'به ارائه‌دهنده ویدئو نیاز دارد؛ در دسترس بودن تضمین‌شده نیست.', action: 'ورود به استودیوی ویدئو' },
      audio: { name: 'جهان صدا', description: 'مسیر ساخت صدا و موسیقی را بررسی کن.', features: ['ثبت پرامپت صوتی', 'پیگیری وضعیت کار غیرهم‌زمان', 'بررسی خروجی پس از تنظیم ارائه‌دهنده سازگار'], status: 'به ارائه‌دهنده صوتی نیاز دارد؛ در دسترس بودن تضمین‌شده نیست.', action: 'ورود به استودیوی صدا' },
      character: { name: 'جهان شخصیت', description: 'برای شخصیت‌های اصیل، طرح بصری بساز.', features: ['پرامپت طراحی شخصیت', 'ثبت کار تولید تصویر', 'بررسی تصویر در صورت فعال بودن ارائه‌دهنده'], status: 'تولید تصویر وابسته به ارائه‌دهندهٔ تصویر پیکربندی‌شده است.', action: 'ساخت طرح شخصیت' },
      world3d: { name: 'جهان سه‌بعدی', description: 'مفهوم محیط سه‌بعدی و مسیر ساخت اتاق را بررسی کن.', features: ['شرح و تنظیم اتاق سه‌بعدی', 'درخواست پیش‌نمایش یا ساخت', 'پیگیری Worker و بررسی خروجی'], status: 'پیش‌نمایش/ساخت UE5 به Worker اختصاصی و تأیید runtime نیاز دارد.', action: 'ورود به آزمایشگاه سه‌بعدی' },
    },
  },
};

const CinematicWorldLanding: React.FC = () => {
  const { i18n } = useTranslation();
  const navigate = useNavigate();
  const language = i18n.language.startsWith('fa') ? 'fa' : 'en';
  const fa = language === 'fa';
  const t = COPY[language];
  const [selectedWorld, setSelectedWorld] = useState<WorldKey | null>(null);
  const [prompt, setPrompt] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const setEnteredWorld = useUniverseStore((state) => state.setEnteredWorld);
  const selected = useMemo(() => WORLDS.find((world) => world.key === selectedWorld), [selectedWorld]);
  const SelectedIcon = selected?.icon;
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const exitWorld = () => {
    setSelectedWorld(null);
    setEnteredWorld(null);
  };
  const chooseWorld = (key: WorldKey) => {
    const index = WORLDS.findIndex((world) => world.key === key);
    if (index < 0) return;
    setSelectedWorld(key);
    setEnteredWorld(index);
  };

  useEffect(() => {
    if (!selectedWorld) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') exitWorld(); };
    const previousOverflow = document.body.style.overflow;
    document.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [selectedWorld]);

  const switchLanguage = () => {
    const next = fa ? 'en' : 'fa';
    void i18n.changeLanguage(next);
    localStorage.setItem('language', next);
    document.documentElement.lang = next;
    document.documentElement.dir = next === 'fa' ? 'rtl' : 'ltr';
  };

  const enterWorld = (key: WorldKey, customPrompt?: string) => {
    const world = WORLDS.find((item) => item.key === key);
    if (!world) return;
    const query = new URLSearchParams();
    query.set('prompt', customPrompt?.trim() || world.prompt);
    const studioType = key === 'games' ? 'game' : key === 'character' || key === 'world3d' ? 'image' : key;
    const target = key === 'web' ? '/website-builder' : key === 'world3d' ? '/studio/3d' : '/studio';
    if (key !== 'web' && key !== 'world3d') query.set('type', studioType);
    exitWorld();
    const destination = `${target}?${query.toString()}`;
    navigate(apiClient.getToken() ? destination : `/login?redirect=${encodeURIComponent(destination)}`);
  };

  const submitPrompt = (event: React.FormEvent) => {
    event.preventDefault();
    if (!prompt.trim()) return;
    const destination = `/studio?prompt=${encodeURIComponent(prompt.trim())}`;
    navigate(apiClient.getToken() ? destination : `/login?redirect=${encodeURIComponent(destination)}`);
  };

  return (
    <main className={`cinematic-universe ${fa ? 'is-fa' : ''}`} dir={fa ? 'rtl' : 'ltr'}>
      <div className="cu-scene" aria-hidden="true"><Suspense fallback={<div className="cu-fallback" />}><HeroScene onSelectWorld={(index) => { const world = WORLDS[index]; if (world) chooseWorld(world.key); }} /></Suspense><div className="cu-vignette" /></div>
      <header className="cu-header">
        <Link className="cu-brand" to="/" aria-label={t.navHome}><img src="/assets/logo-mark-256.png" alt="" /><span>SINA <b>AI STUDIO</b><small>FROM A SINGLE IDEA TO AN ENTIRE UNIVERSE</small></span></Link>
        <nav className={`cu-nav ${menuOpen ? 'is-open' : ''}`} aria-label={fa ? 'ناوبری' : 'Navigation'}>
          <button type="button" onClick={exitWorld}>{t.navHome}</button><a href="#cu-worlds" onClick={() => setMenuOpen(false)}>{t.navWorlds}</a>
          <button type="button" className="cu-mobile-signin" onClick={() => navigate(apiClient.getToken() ? '/dashboard' : '/login')}>{t.login}</button>
        </nav>
        <div className="cu-header-actions"><button className="cu-language" type="button" onClick={switchLanguage}><LanguageRoundedIcon /> {fa ? 'EN' : 'فا'}</button><button className="cu-signin" type="button" onClick={() => navigate(apiClient.getToken() ? '/dashboard' : '/login')}>{t.login}</button><button className="cu-menu-toggle" type="button" aria-label={menuOpen ? t.close : 'Menu'} aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)}><span /><span /><span /></button></div>
      </header>
      <section className="cu-hero" aria-labelledby="cu-title">
        <div className="cu-hero-copy"><span className="cu-kicker"><i />{t.kicker}</span><h1 id="cu-title">{t.headline}<strong>{t.slogan}</strong></h1><p>{t.description}</p><form className="cu-prompt" onSubmit={submitPrompt}><input value={prompt} onChange={(event) => setPrompt(event.target.value)} aria-label={t.promptHint} placeholder={t.promptHint} maxLength={4000} /><button type="submit"><RocketLaunchRoundedIcon />{t.launch}<ArrowForwardRoundedIcon /></button></form></div>
        <div className="cu-system" id="cu-worlds" aria-label={t.orbitHint}><div className="cu-core" aria-hidden="true"><span className="cu-core-glow" /><img src="/assets/logo-mark-256.png" alt="" /><b>SINA</b><small>AI STUDIO</small></div><div className="cu-orbit cu-orbit-a" aria-hidden="true" /><div className="cu-orbit cu-orbit-b" aria-hidden="true" /><div className="cu-orbit cu-orbit-c" aria-hidden="true" />{WORLDS.map((world, index) => { const Icon = world.icon; return <button key={world.key} type="button" className={`cu-planet cu-planet-${index + 1}`} style={{ '--planet-color': world.color } as React.CSSProperties} aria-label={`${fa ? 'ورود به ' : 'Enter '}${t.worlds[world.key].name}`} onClick={() => chooseWorld(world.key)}><span className="cu-planet-surface"><Icon /></span><span className="cu-planet-name">{t.worlds[world.key].name}</span></button>; })}</div>
        <div className="cu-scroll-cue"><span />{t.orbitHint}</div>
      </section>
      <footer className="cu-footer"><span>{t.selectHint}</span><span>{t.betaNote}</span></footer>
      {selected && selectedWorld && SelectedIcon && <div className="cu-entry" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) exitWorld(); }}><section className="cu-world-interior" role="dialog" aria-modal="true" aria-labelledby="cu-world-title" onKeyDown={(event) => { if (event.key !== 'Tab') return; const focusable = event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),[tabindex]:not([tabindex="-1"])'); const first = focusable[0]; const last = focusable[focusable.length - 1]; if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); } }} style={{ '--planet-color': selected.color } as React.CSSProperties}><button ref={closeButtonRef} type="button" className="cu-back" onClick={exitWorld}><ArrowBackRoundedIcon />{t.back}</button><div className="cu-interior-heading"><span className="cu-interior-orb"><SelectedIcon /></span><div><span className="cu-kicker">{t.capabilities}</span><h2 id="cu-world-title">{t.worlds[selectedWorld].name}</h2><p>{t.worlds[selectedWorld].description}</p></div></div><div className="cu-inner-world"><div className="cu-inner-planet" aria-hidden="true"><span /><i /><b /></div><div className="cu-capability-panel"><h3>{t.capabilities}</h3><ul>{t.worlds[selectedWorld].features.map((feature) => <li key={feature}><span>✦</span>{feature}</li>)}</ul><div className="cu-availability"><span>{t.status}</span><p>{t.worlds[selectedWorld].status}</p></div><button type="button" className="cu-enter-action" onClick={() => enterWorld(selectedWorld)}>{t.worlds[selectedWorld].action}<ArrowForwardRoundedIcon /></button></div></div><button type="button" className="cu-close" aria-label={t.close} onClick={exitWorld}><CloseRoundedIcon /></button></section></div>}
    </main>
  );
};
export default CinematicWorldLanding;
