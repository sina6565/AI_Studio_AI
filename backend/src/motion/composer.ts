/**
 * SINA AI STUDIO - Motion graphics composer (original SINA code).
 *
 * MotionSpec -> one HyperFrames composition (index.html). Every visual is a
 * SINA-authored scene template animated with plain CSS @keyframes, which the
 * HyperFrames runtime seeks frame by frame (no GSAP: its licence bars tools
 * that compete with Webflow's animation builder). All spec text is HTML-escaped;
 * the page loads nothing from the network - the font file sits next to it.
 */
import { ASPECT_SIZE, MotionScene, MotionSpec, MotionTheme, totalSeconds } from './schema';

export interface Palette { bg0: string; bg1: string; accent: string; accent2: string; ink: string; muted: string; glow: string }

export const PALETTES: Record<MotionTheme, Palette> = {
  sina_gold: { bg0: '#03040a', bg1: '#0d1230', accent: '#f5c96a', accent2: '#5b8cff', ink: '#fff8e8', muted: '#c9c3b4', glow: 'rgba(245,201,106,0.55)' },
  neon_blue: { bg0: '#02030c', bg1: '#061a3a', accent: '#4fd8ff', accent2: '#8a5bff', ink: '#eefbff', muted: '#a8c4d6', glow: 'rgba(79,216,255,0.55)' },
  sunset: { bg0: '#0c0408', bg1: '#3a0f24', accent: '#ff9a5b', accent2: '#ff4f8b', ink: '#fff3ec', muted: '#e2c2b8', glow: 'rgba(255,154,91,0.5)' },
  aurora: { bg0: '#020a08', bg1: '#06302a', accent: '#5bffb6', accent2: '#5bb8ff', ink: '#effff8', muted: '#b4d8cc', glow: 'rgba(91,255,182,0.45)' },
  mono: { bg0: '#050505', bg1: '#1c1c1f', accent: '#ffffff', accent2: '#9a9aa3', ink: '#ffffff', muted: '#b9b9c0', glow: 'rgba(255,255,255,0.35)' },
};

export const FONT_FILE = 'Vazirmatn-Bold.ttf';

export interface ComposeOptions {
  /** File name (inside the project folder) of an image used instead of the gold orb in logo scenes. Internal promos only. */
  brandMarkFile?: string;
  /** Seed for the star field; defaults to a hash of the spec. */
  seed?: string;
}

export interface Composition {
  html: string;
  width: number;
  height: number;
  durationSec: number;
  fps: number;
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"'`=]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;', '=': '&#61;' }[ch] as string));
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function rng(seed: number): () => number {
  let a = seed || 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const s = (n: number) => `${Math.round(n * 1000) / 1000}s`;

/** Inline style for one animation that starts `at` seconds into the film. */
function anim(name: string, dur: number, at: number, extra = 'cubic-bezier(.2,.8,.2,1) both'): string {
  return `animation:${name} ${s(dur)} ${extra};animation-delay:${s(at)}`;
}

function sceneBody(scene: MotionScene, start: number, opts: ComposeOptions, rtl: boolean): string {
  // HyperFrames seeks a clip's CSS animations on the clip's own clock, so
  // delays are relative to the scene start (start is kept for clarity/tests).
  const t = (offset: number) => offset + start * 0;
  const d = scene.duration;
  switch (scene.kind) {
    case 'title': {
      const words = scene.title.split(' ');
      const step = Math.min(0.12, 0.6 / Math.max(1, words.length));
      return `<div class="stack center">
  <h1 class="title">${words.map((w, i) => `<span class="w" style="${anim('wordIn', 0.7, t(0.15 + i * step))}">${escapeHtml(w)}</span>`).join(' ')}</h1>
  <div class="rule" style="${anim('ruleIn', 0.8, t(0.45 + words.length * step))}"></div>
  ${scene.subtitle ? `<p class="sub" style="${anim('fadeUp', 0.8, t(0.6 + words.length * step))}">${escapeHtml(scene.subtitle)}</p>` : ''}
</div>`;
    }
    case 'kinetic': {
      const slot = d / scene.words.length;
      return `<div class="kinetic">${scene.words.map((w, i) => `<span class="kw" style="${anim('kinetic', slot + 0.05, t(i * slot), 'linear both')}">${escapeHtml(w)}</span>`).join('')}</div>`;
    }
    case 'stat':
      return `<div class="stack center">
  <div class="stat" style="${anim('pop', 0.9, t(0.15))}">${escapeHtml(scene.value)}</div>
  <p class="sub" style="${anim('fadeUp', 0.8, t(0.55))}">${escapeHtml(scene.label)}</p>
</div>`;
    case 'list':
      return `<div class="stack ${rtl ? 'start-rtl' : 'start'}">
  <h2 class="heading" style="${anim('fadeUp', 0.7, t(0.1))}">${escapeHtml(scene.heading)}</h2>
  <ul class="list">${scene.items.map((item, i) => `<li style="${anim(rtl ? 'slideInR' : 'slideInL', 0.7, t(0.45 + i * 0.28))}"><i class="dot"></i><span>${escapeHtml(item)}</span></li>`).join('')}</ul>
</div>`;
    case 'quote':
      return `<div class="stack center">
  <div class="qmark" style="${anim('pop', 0.8, t(0.05))}">“</div>
  <blockquote class="quote" style="${anim('fadeUp', 1.0, t(0.3))}">${escapeHtml(scene.text)}</blockquote>
  ${scene.author ? `<p class="author" style="${anim('fadeUp', 0.8, t(0.8))}">— ${escapeHtml(scene.author)}</p>` : ''}
</div>`;
    case 'logo': {
      const mark = opts.brandMarkFile
        ? `<img class="mark" src="${escapeHtml(opts.brandMarkFile)}" alt="" style="${anim('markIn', 1.2, t(0.05))}"/>`
        : `<div class="orbWrap" style="${anim('markIn', 1.2, t(0.05))}"><div class="orb"></div><div class="ring" style="${anim('spin', 12, t(0), 'linear both')}"></div></div>`;
      return `<div class="stack center">
  ${mark}
  <div class="wordmark" style="${anim('track', 1.4, t(0.5))}">${escapeHtml(scene.text)}</div>
  ${scene.tagline ? `<p class="sub" style="${anim('fadeUp', 0.8, t(1.0))}">${escapeHtml(scene.tagline)}</p>` : ''}
</div>`;
    }
    case 'cta':
      return `<div class="stack center">
  <h2 class="heading big" style="${anim('fadeUp', 0.8, t(0.1))}">${escapeHtml(scene.text)}</h2>
  <div class="btn" style="${anim('pop', 0.8, t(0.6))}"><span>${escapeHtml(scene.button)}</span><i class="shine" style="${anim('shine', 1.4, t(1.1), 'ease-in-out both')}"></i></div>
</div>`;
    default:
      return '';
  }
}

function starField(seed: number, width: number, height: number): string {
  const rand = rng(seed);
  const layers: string[] = [];
  for (let layer = 0; layer < 3; layer += 1) {
    const dots: string[] = [];
    const count = [70, 40, 18][layer];
    for (let i = 0; i < count; i += 1) {
      const x = Math.round(rand() * width);
      const y = Math.round(rand() * height);
      const alpha = (0.35 + rand() * 0.6).toFixed(2);
      dots.push(`${x}px ${y}px 0 ${layer === 2 ? 1 : 0}px rgba(255,255,255,${alpha})`);
    }
    layers.push(`<i class="stars s${layer}" style="box-shadow:${dots.join(',')}"></i>`);
  }
  return layers.join('');
}

export function composeMotionHtml(spec: MotionSpec, opts: ComposeOptions = {}): Composition {
  const { width, height } = ASPECT_SIZE[spec.aspect];
  const total = totalSeconds(spec.scenes);
  const p = PALETTES[spec.theme];
  const rtl = spec.locale === 'fa';
  const u = Math.min(width, height) / 100; // 1 unit = 1% of the short side
  const seed = hash(opts.seed || JSON.stringify(spec));
  const rand = rng(seed ^ 0x9e3779b9);
  const blobs = [0, 1, 2].map((i) => ({ x: Math.round(rand() * 70 + 5), y: Math.round(rand() * 70 + 5), size: Math.round(55 + rand() * 35), hue: i % 2 ? p.accent2 : p.accent }));

  let cursor = 0;
  const scenes = spec.scenes.map((scene, index) => {
    const start = cursor;
    cursor += scene.duration;
    const fadeAt = scene.duration - 0.45;
    return `<section id="scene-${index}" class="scene clip" data-start="${start}" data-duration="${scene.duration}" data-track-index="1">
  <div class="scene-inner" style="${anim('sceneOut', 0.45, fadeAt, 'ease-in forwards')}">
${sceneBody(scene, start, opts, rtl)}
  </div>
</section>`;
  }).join('\n');

  const css = `
@font-face{font-family:"SinaMotion";src:url("${FONT_FILE}") format("truetype");font-weight:700;font-display:block}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${width}px;height:${height}px;overflow:hidden;background:${p.bg0}}
#root{position:relative;width:${width}px;height:${height}px;overflow:hidden;font-family:"SinaMotion",sans-serif;color:${p.ink};
  background:radial-gradient(120% 90% at 50% 110%,${p.bg1} 0%,${p.bg0} 62%)}
.bg{position:absolute;inset:0}
.blob{position:absolute;border-radius:50%;opacity:.34}
.stars{position:absolute;left:0;top:0;width:1px;height:1px;border-radius:50%}
.s0{animation:twinkle 3.2s ease-in-out infinite alternate}
.s1{animation:twinkle 2.3s ease-in-out .7s infinite alternate}
.s2{animation:drift ${s(total)} linear both}
.orbit{position:absolute;left:50%;top:50%;width:${Math.round(150 * u)}px;height:${Math.round(150 * u)}px;margin:-${Math.round(75 * u)}px 0 0 -${Math.round(75 * u)}px;border-radius:50%;
  border:1px solid rgba(255,255,255,.07);transform:rotateX(68deg);animation:spin ${s(Math.max(total, 12) * 2)} linear both}
.orbit i{position:absolute;left:50%;top:-${Math.round(0.9 * u)}px;width:${Math.round(1.8 * u)}px;height:${Math.round(1.8 * u)}px;border-radius:50%;background:${p.accent};box-shadow:0 0 ${Math.round(3 * u)}px ${p.glow}}
.vignette{position:absolute;inset:0;background:radial-gradient(90% 80% at 50% 45%,transparent 55%,rgba(0,0,0,.65) 100%)}
.scene{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:${Math.round(8 * u)}px}
.scene-inner{width:100%;height:100%;display:flex;align-items:center;justify-content:center}
.stack{display:flex;flex-direction:column;gap:${Math.round(2.6 * u)}px;max-width:${Math.round(width * 0.86)}px}
.center{align-items:center;text-align:center}
.start{align-items:flex-start;text-align:left;width:${Math.round(width * 0.62)}px}
.start-rtl{align-items:flex-start;text-align:right;width:${Math.round(width * 0.62)}px}
.title{font-size:${Math.round(9.5 * u)}px;line-height:1.12;letter-spacing:${rtl ? '0' : '-0.02em'};text-shadow:0 0 ${Math.round(4 * u)}px ${p.glow}}
.w{display:inline-block}
.rule{width:${Math.round(18 * u)}px;height:${Math.max(2, Math.round(0.6 * u))}px;border-radius:9px;background:linear-gradient(90deg,${p.accent2},${p.accent});box-shadow:0 0 ${Math.round(2 * u)}px ${p.glow}}
.sub{font-size:${Math.round(4.2 * u)}px;line-height:1.45;color:${p.muted};max-width:${Math.round(width * 0.75)}px}
.heading{font-size:${Math.round(6.6 * u)}px;line-height:1.2}
.heading.big{font-size:${Math.round(8.4 * u)}px;text-shadow:0 0 ${Math.round(4 * u)}px ${p.glow}}
.kinetic{position:relative;width:100%;height:${Math.round(30 * u)}px}
.kw{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:${Math.round(15 * u)}px;letter-spacing:${rtl ? '0' : '-0.03em'};
  background:linear-gradient(180deg,${p.ink} 30%,${p.accent} 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 0 ${Math.round(3 * u)}px ${p.glow})}
.stat{font-size:${Math.round(26 * u)}px;line-height:1;background:linear-gradient(180deg,${p.ink},${p.accent});-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 0 ${Math.round(5 * u)}px ${p.glow})}
.list{list-style:none;display:flex;flex-direction:column;gap:${Math.round(2.4 * u)}px}
.list li{display:flex;align-items:center;gap:${Math.round(2.4 * u)}px;font-size:${Math.round(5 * u)}px}
.dot{flex:none;width:${Math.round(2.2 * u)}px;height:${Math.round(2.2 * u)}px;border-radius:50%;background:${p.accent};box-shadow:0 0 ${Math.round(2.5 * u)}px ${p.glow}}
.qmark{font-size:${Math.round(22 * u)}px;line-height:.6;color:${p.accent};text-shadow:0 0 ${Math.round(4 * u)}px ${p.glow}}
.quote{font-size:${Math.round(5.6 * u)}px;line-height:1.45;max-width:${Math.round(width * 0.78)}px}
.author{font-size:${Math.round(3.6 * u)}px;color:${p.muted}}
.orbWrap{position:relative;width:${Math.round(26 * u)}px;height:${Math.round(26 * u)}px}
.orb{position:absolute;inset:${Math.round(4 * u)}px;border-radius:50%;background:radial-gradient(circle at 34% 30%,#fffbe8 0%,${p.accent} 38%,#7a4a08 78%,#2a1700 100%);
  box-shadow:0 0 ${Math.round(8 * u)}px ${p.glow},inset -${Math.round(2 * u)}px -${Math.round(2 * u)}px ${Math.round(5 * u)}px rgba(0,0,0,.55)}
.ring{position:absolute;inset:0;border-radius:50%;border:${Math.max(2, Math.round(0.5 * u))}px solid ${p.accent2};border-left-color:transparent;border-bottom-color:transparent;box-shadow:0 0 ${Math.round(2 * u)}px ${p.glow}}
.mark{width:${Math.round(30 * u)}px;height:auto;filter:drop-shadow(0 0 ${Math.round(5 * u)}px ${p.glow})}
.wordmark{font-size:${Math.round(9 * u)}px;letter-spacing:${rtl ? '0' : '0.14em'};text-shadow:0 0 ${Math.round(4 * u)}px ${p.glow}}
.btn{position:relative;overflow:hidden;padding:${Math.round(2.4 * u)}px ${Math.round(6 * u)}px;border-radius:999px;font-size:${Math.round(4.4 * u)}px;color:${p.bg0};
  background:linear-gradient(90deg,${p.accent},${p.accent2});box-shadow:0 0 ${Math.round(5 * u)}px ${p.glow}}
.shine{position:absolute;top:0;bottom:0;width:40%;left:-60%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.75),transparent);transform:skewX(-20deg)}
@keyframes wordIn{from{opacity:0;transform:translateY(${Math.round(4 * u)}px);filter:blur(${Math.round(1.2 * u)}px)}to{opacity:1;transform:none;filter:blur(0)}}
@keyframes fadeUp{from{opacity:0;transform:translateY(${Math.round(3 * u)}px)}to{opacity:1;transform:none}}
@keyframes ruleIn{from{opacity:0;transform:scaleX(0)}to{opacity:1;transform:scaleX(1)}}
@keyframes pop{0%{opacity:0;transform:scale(.6)}60%{opacity:1;transform:scale(1.06)}100%{opacity:1;transform:scale(1)}}
@keyframes slideInL{from{opacity:0;transform:translateX(-${Math.round(6 * u)}px)}to{opacity:1;transform:none}}
@keyframes slideInR{from{opacity:0;transform:translateX(${Math.round(6 * u)}px)}to{opacity:1;transform:none}}
@keyframes kinetic{0%{opacity:0;transform:scale(1.35);filter:blur(${Math.round(1.6 * u)}px)}14%{opacity:1;transform:scale(1);filter:blur(0)}80%{opacity:1;transform:scale(.97)}100%{opacity:0;transform:scale(.9);filter:blur(${Math.round(1 * u)}px)}}
@keyframes markIn{from{opacity:0;transform:scale(.4) rotate(-25deg)}to{opacity:1;transform:none}}
@keyframes track{from{opacity:0;letter-spacing:${rtl ? '0' : '0.6em'};filter:blur(${Math.round(1 * u)}px)}to{opacity:1;filter:blur(0)}}
@keyframes shine{from{left:-60%}to{left:130%}}
@keyframes sceneOut{from{opacity:1;filter:blur(0)}to{opacity:0;filter:blur(${Math.round(1.2 * u)}px)}}
@keyframes spin{from{transform:rotateX(68deg) rotate(0)}to{transform:rotateX(68deg) rotate(360deg)}}
@keyframes twinkle{from{opacity:.35}to{opacity:1}}
@keyframes drift{from{transform:translate(0,0)}to{transform:translate(-${Math.round(3 * u)}px,${Math.round(2 * u)}px)}}
@keyframes float{from{transform:translate(0,0) scale(1)}to{transform:translate(${Math.round(6 * u)}px,-${Math.round(4 * u)}px) scale(1.12)}}
`;

  const bg = `<div class="bg clip" data-start="0" data-duration="${total}" data-track-index="0">
  ${blobs.map((b, i) => `<i class="blob" style="left:${b.x}%;top:${b.y}%;width:${b.size * u}px;height:${b.size * u}px;margin:-${(b.size * u) / 2}px 0 0 -${(b.size * u) / 2}px;background:radial-gradient(circle,${b.hue} 0%,transparent 68%);animation:float ${s(total)} ease-in-out ${s(-i * 1.7)} both alternate"></i>`).join('\n  ')}
  ${starField(seed, width, height)}
  <div class="orbit"><i></i></div>
  <div class="vignette"></div>
</div>`;

  const html = `<!doctype html>
<html lang="${spec.locale}" dir="${rtl ? 'rtl' : 'ltr'}">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=${width}, height=${height}"/>
<meta name="generator" content="SINA AI STUDIO motion graphics"/>
<style>${css}</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${total}" data-width="${width}" data-height="${height}" data-fps="${spec.fps}">
${bg}
${scenes}
</div>
</body>
</html>
`;
  return { html, width, height, durationSec: total, fps: spec.fps };
}
