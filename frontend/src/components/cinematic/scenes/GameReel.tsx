import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCanvasLoop } from './canvasLoop';
import { REEL_GENRES, STRIKE_ACTIVE, arcadeShotHits, duelFrame, duelHealth, exchangeLands, reelGenreAt, roadCurve, type ReelGenre } from './gameReelMath';
import { sfx } from '../fx/sfx';

/**
 * "Live gameplay" monitor in the GAME world: original Canvas 2D scenes in the
 * style of famous genres (fighting duel, rally drifting, arcade shooter),
 * rendered in real time as if someone were playing. All art is drawn by code.
 */
type Star = { x: number; y: number; s: number };
type Enemy = { x: number; y: number; vx: number; hp: number; boom: number };
type Shot = { x: number; y: number; py: number };

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function drawFighter(g: CanvasRenderingContext2D, x: number, ground: number, s: number, face: 1 | -1, color: string, glow: string, pose: { punch: number; kick: number; hurt: number; bob: number }) {
  g.save();
  g.translate(x - pose.hurt * 14 * face, ground);
  g.scale(face * s, s);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.shadowColor = glow;
  g.shadowBlur = 14;
  const bob = Math.sin(pose.bob) * 2;
  // legs
  g.strokeStyle = color;
  g.lineWidth = 9;
  g.beginPath();
  g.moveTo(0, -46 + bob);
  g.lineTo(-12, -22);
  g.lineTo(-16, 0);
  g.moveTo(0, -46 + bob);
  if (pose.kick > 0) {
    g.lineTo(22 + pose.kick * 18, -40 - pose.kick * 8);
    g.lineTo(40 + pose.kick * 22, -44 - pose.kick * 14);
  } else {
    g.lineTo(12, -22);
    g.lineTo(18, 0);
  }
  g.stroke();
  // torso
  g.lineWidth = 15;
  g.beginPath();
  g.moveTo(0, -48 + bob);
  g.lineTo(4 - pose.hurt * 6, -84 + bob);
  g.stroke();
  // arms: guard + punch
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(4, -80 + bob);
  g.lineTo(18, -70 + bob);
  g.lineTo(22, -86 + bob);
  g.moveTo(4, -80 + bob);
  g.lineTo(18 + pose.punch * 26, -80 + bob - pose.punch * 4);
  g.lineTo(28 + pose.punch * 34, -84 + bob - pose.punch * 8);
  g.stroke();
  // head with visor
  g.fillStyle = color;
  g.beginPath();
  g.arc(6 - pose.hurt * 6, -98 + bob, 10, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = glow;
  g.fillRect(8 - pose.hurt * 6, -101 + bob, 9, 3);
  g.restore();
}

function hudBar(g: CanvasRenderingContext2D, x: number, y: number, w: number, v: number, rtl: boolean, c: string) {
  g.fillStyle = 'rgba(0,0,0,.55)';
  g.fillRect(x, y, w, 9);
  g.fillStyle = c;
  const fw = w * v;
  g.fillRect(rtl ? x + w - fw : x, y, fw, 9);
  g.strokeStyle = 'rgba(255,255,255,.7)';
  g.lineWidth = 1;
  g.strokeRect(x + 0.5, y + 0.5, w - 1, 8);
}

export function GameReel({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pinned, setPinned] = useState<ReelGenre | null>(null);
  const [onAir, setOnAir] = useState<ReelGenre>('fight');
  const pinnedRef = useRef<ReelGenre | null>(null);
  pinnedRef.current = pinned;
  const state = useRef({
    lastGenre: '' as string,
    lastHitK: -1,
    lastEngine: 0,
    stars: [] as Star[],
    enemies: [] as Enemy[],
    shots: [] as Shot[],
    shipX: 0.5,
    z: 0,
    sparks: [] as { x: number; y: number; vx: number; vy: number; life: number }[],
    dust: [] as { x: number; y: number; r: number; life: number }[],
  });

  const visible = useCanvasLoop(canvasRef, (g, w, h, time, dt) => {
    const st = state.current;
    const { genre, local } = reelGenreAt(time, pinnedRef.current);
    if (genre !== st.lastGenre) {
      st.lastGenre = genre;
      setOnAir(genre);
      st.enemies = [];
      st.shots = [];
      st.sparks = [];
      st.dust = [];
    }
    g.clearRect(0, 0, w, h);
    if (genre === 'fight') {
      // Arena: dusk sky, neon skyline, floor reflection.
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#1a0b2e');
      sky.addColorStop(0.6, '#5a1d3c');
      sky.addColorStop(1, '#ff8a3d');
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(10,4,20,.85)';
      for (let i = 0; i < 14; i += 1) {
        const bw = w / 14;
        const bh = h * (0.18 + ((i * 37) % 11) / 30);
        g.fillRect(i * bw, h * 0.72 - bh, bw - 2, bh);
      }
      g.fillStyle = '#120818';
      g.fillRect(0, h * 0.72, w, h * 0.28);
      g.strokeStyle = 'rgba(255,140,80,.25)';
      for (let i = -6; i < 7; i += 1) {
        g.beginPath();
        g.moveTo(w / 2 + i * 18, h * 0.72);
        g.lineTo(w / 2 + i * 70, h);
        g.stroke();
      }
      // Real hit detection (gameReelMath): the fighters stand `gap` fighter
      // units apart, the striking limb's tip is a hitbox only during the
      // move's active frames, and a strike lands only when that tip is inside
      // the defender's hurtbox. Short strikes whiff: no spark, no hurt, no damage.
      const beat = duelFrame(local);
      const [h1, h2] = duelHealth(local);
      const ground = h * 0.86;
      const s = h / 260;
      const half = (beat.gap * s) / 2;
      const swing = beat.extension;
      const lands = exchangeLands(beat.exchange);
      const hurtNow = lands && beat.phase >= STRIKE_ACTIVE[0];
      const hurt = hurtNow ? Math.max(0, 1 - beat.phase) : 0;
      const p1 = { punch: beat.attacker === 0 && beat.move !== 'kick' ? swing : 0, kick: beat.attacker === 0 && beat.move === 'kick' ? swing : 0, hurt: beat.attacker === 1 ? hurt : 0, bob: time * 6 };
      const p2 = { punch: beat.attacker === 1 && beat.move !== 'kick' ? swing : 0, kick: beat.attacker === 1 && beat.move === 'kick' ? swing : 0, hurt: beat.attacker === 0 ? hurt : 0, bob: time * 6 + 1.4 };
      const p1x = w / 2 - half;
      const p2x = w / 2 + half;
      const k = beat.exchange;
      const impact = beat.hit && st.lastHitK !== k;
      const shake = beat.hit ? rand(-3, 3) : 0;
      g.save();
      g.translate(shake, 0);
      drawFighter(g, p1x, ground, s, 1, '#2fd3ff', '#bff6ff', p1);
      drawFighter(g, p2x, ground, s, -1, '#ff4d6d', '#ffd1db', p2);
      g.restore();
      if (impact) {
        st.lastHitK = k;
        // spark exactly where the limb tip meets the defender
        const hx = beat.attacker === 0 ? p1x + beat.tip.x * s : p2x - beat.tip.x * s;
        const hy = ground + beat.tip.y * s;
        for (let i = 0; i < 16; i += 1) st.sparks.push({ x: hx, y: hy, vx: rand(-160, 160), vy: rand(-180, 60), life: 1 });
        if (visible.current) sfx.cue('hit');
      }
      g.globalCompositeOperation = 'lighter';
      st.sparks = st.sparks.filter((p) => (p.life -= dt * 2.4) > 0);
      for (const p of st.sparks) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 400 * dt;
        g.fillStyle = `rgba(255,${180 + Math.round(p.life * 70)},90,${p.life})`;
        g.fillRect(p.x, p.y, 3, 3);
      }
      g.globalCompositeOperation = 'source-over';
      const bw = w * 0.36;
      hudBar(g, w * 0.06, 14, bw, h1, true, '#ffd23f');
      hudBar(g, w * 0.94 - bw, 14, bw, h2, false, '#ffd23f');
      g.fillStyle = '#fff';
      g.font = `700 ${Math.round(h * 0.06)}px Orbitron, sans-serif`;
      g.textAlign = 'center';
      g.fillText(String(Math.max(0, 99 - Math.floor(local * 3))).padStart(2, '0'), w / 2, 24);
      if (local < 1.1) {
        g.font = `900 ${Math.round(h * 0.15)}px Orbitron, sans-serif`;
        g.fillStyle = `rgba(255,220,120,${1 - local / 1.1})`;
        g.fillText(local < 0.55 ? 'ROUND 2' : 'FIGHT!', w / 2, h * 0.45);
      }
      if (beat.hit) {
        g.font = `800 ${Math.round(h * 0.07)}px Orbitron, sans-serif`;
        g.fillStyle = '#fff3b0';
        g.fillText(`${2 + (k % 4)} HIT COMBO`, beat.attacker === 0 ? w * 0.26 : w * 0.74, h * 0.3);
      }
    } else if (genre === 'rally') {
      // Pseudo-3D rally stage: chase camera, curving road, drifting car, dust.
      st.z += dt * 900;
      const horizon = h * 0.42;
      const sky = g.createLinearGradient(0, 0, 0, horizon);
      sky.addColorStop(0, '#2b6cb0');
      sky.addColorStop(1, '#f6ad55');
      g.fillStyle = sky;
      g.fillRect(0, 0, w, horizon);
      g.fillStyle = '#7b4a2a';
      g.beginPath();
      g.moveTo(0, horizon);
      for (let x = 0; x <= w; x += w / 8) g.lineTo(x, horizon - 18 - Math.abs(Math.sin(x * 0.02 + 1)) * 30);
      g.lineTo(w, horizon);
      g.fill();
      g.fillStyle = '#c58b4a';
      g.fillRect(0, horizon, w, h - horizon);
      const rows = 60;
      let curveX = 0;
      for (let i = rows; i > 0; i -= 1) {
        const p = i / rows;
        const y = horizon + (h - horizon) * (1 - p) ** 1.2;
        const dz = st.z + p * 2400;
        curveX += roadCurve(dz) * 2.4 * (1 - p);
        const half = (w * 0.48) * (1 - p) + 8;
        const cx = w / 2 + curveX * (1 - p) * 9 - roadCurve(st.z) * w * 0.12 * (1 - p);
        const stripe = Math.floor(dz / 180) % 2 === 0;
        g.fillStyle = stripe ? '#8d6a49' : '#7f5f41';
        g.fillRect(cx - half, y, half * 2, (h - horizon) / rows + 2);
        g.fillStyle = stripe ? '#fff' : '#e53e3e';
        g.fillRect(cx - half - half * 0.08, y, half * 0.08, (h - horizon) / rows + 2);
        g.fillRect(cx + half, y, half * 0.08, (h - horizon) / rows + 2);
      }
      const drift = roadCurve(st.z + 300);
      const carX = w / 2 + drift * w * 0.06;
      const carY = h * 0.8;
      const cw = w * 0.2;
      const chh = cw * 0.42;
      // dust plume behind the car
      if (Math.random() < 0.9) st.dust.push({ x: carX + rand(-cw * 0.4, cw * 0.4) - drift * 16, y: carY + chh * 0.3, r: rand(6, 14), life: 1 });
      st.dust = st.dust.filter((d) => (d.life -= dt * 1.3) > 0);
      for (const d of st.dust) {
        d.y += dt * 30;
        d.r += dt * 40;
        d.x -= drift * dt * 60;
        g.fillStyle = `rgba(230,190,140,${d.life * 0.35})`;
        g.beginPath();
        g.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        g.fill();
      }
      g.save();
      g.translate(carX, carY);
      g.rotate(drift * 0.18);
      g.fillStyle = 'rgba(0,0,0,.35)';
      g.fillRect(-cw * 0.55, chh * 0.4, cw * 1.1, chh * 0.25);
      g.fillStyle = '#1a202c';
      g.fillRect(-cw * 0.5, chh * 0.15, cw * 0.2, chh * 0.4);
      g.fillRect(cw * 0.3, chh * 0.15, cw * 0.2, chh * 0.4);
      const body = g.createLinearGradient(0, -chh, 0, chh);
      body.addColorStop(0, '#ffe066');
      body.addColorStop(1, '#f08c00');
      g.fillStyle = body;
      g.beginPath();
      g.moveTo(-cw * 0.48, chh * 0.3);
      g.lineTo(-cw * 0.42, -chh * 0.2);
      g.lineTo(-cw * 0.25, -chh * 0.75);
      g.lineTo(cw * 0.25, -chh * 0.75);
      g.lineTo(cw * 0.42, -chh * 0.2);
      g.lineTo(cw * 0.48, chh * 0.3);
      g.closePath();
      g.fill();
      g.fillStyle = '#1f2a44';
      g.fillRect(-cw * 0.2, -chh * 0.68, cw * 0.4, chh * 0.32);
      g.fillStyle = '#ff2d2d';
      g.fillRect(-cw * 0.44, -chh * 0.12, cw * 0.12, chh * 0.12);
      g.fillRect(cw * 0.32, -chh * 0.12, cw * 0.12, chh * 0.12);
      g.fillStyle = '#0b1020';
      g.font = `800 ${Math.round(chh * 0.28)}px Orbitron, sans-serif`;
      g.textAlign = 'center';
      g.fillText('07', 0, chh * 0.18);
      g.restore();
      // HUD: speed + split
      const speed = Math.round(142 + Math.abs(drift) * 20 + Math.sin(time * 2) * 6);
      g.fillStyle = 'rgba(0,0,0,.45)';
      g.fillRect(w - 112, h - 40, 100, 30);
      g.fillStyle = '#fff';
      g.font = `700 ${Math.round(h * 0.07)}px Orbitron, sans-serif`;
      g.textAlign = 'right';
      g.fillText(`${speed} km/h`, w - 18, h - 18);
      g.textAlign = 'left';
      g.font = `600 ${Math.round(h * 0.05)}px Orbitron, sans-serif`;
      g.fillText(`SS3  ${(local + 61.2).toFixed(2)}s`, 12, 22);
      if (visible.current && time - st.lastEngine > 2.4) {
        st.lastEngine = time;
        sfx.cue('engine');
      }
    } else {
      // Arcade space shooter.
      if (!st.stars.length) for (let i = 0; i < 70; i += 1) st.stars.push({ x: Math.random(), y: Math.random(), s: rand(0.3, 1.4) });
      g.fillStyle = '#050816';
      g.fillRect(0, 0, w, h);
      for (const s of st.stars) {
        s.y += dt * 0.25 * s.s;
        if (s.y > 1) s.y = 0;
        g.fillStyle = `rgba(200,220,255,${0.4 + s.s * 0.4})`;
        g.fillRect(s.x * w, s.y * h, s.s * 1.6, s.s * 1.6);
      }
      if (st.enemies.length < 6 && Math.random() < dt * 2.2) st.enemies.push({ x: rand(0.1, 0.9), y: -0.05, vx: rand(-0.12, 0.12), hp: 2, boom: 0 });
      const target = st.enemies.find((e) => e.boom === 0);
      st.shipX += ((target ? target.x : 0.5 + Math.sin(time) * 0.2) - st.shipX) * Math.min(1, dt * 3);
      if (Math.random() < dt * 9) st.shots.push({ x: st.shipX, y: 0.84, py: 0.84 });
      st.shots = st.shots.filter((s) => {
        s.py = s.y;
        return (s.y -= dt * 1.4) > -0.05;
      });
      for (const e of st.enemies) {
        if (e.boom > 0) {
          e.boom += dt * 2.2;
          continue;
        }
        e.y += dt * 0.18;
        e.x += e.vx * dt;
        if (e.x < 0.06 || e.x > 0.94) e.vx *= -1;
        for (const s of st.shots) {
          if (s.y > -0.5 && arcadeShotHits(s.x * w, s.y * h, s.py * h, e.x * w, e.y * h)) {
            s.y = -1;
            e.hp -= 1;
            if (e.hp <= 0) {
              e.boom = 0.01;
              if (visible.current) sfx.cue('hit');
            }
          }
        }
      }
      st.enemies = st.enemies.filter((e) => e.y < 1.1 && e.boom < 1);
      g.fillStyle = '#7df9ff';
      for (const s of st.shots) g.fillRect(s.x * w - 1.5, s.y * h, 3, 10);
      for (const e of st.enemies) {
        const ex = e.x * w;
        const ey = e.y * h;
        if (e.boom > 0) {
          g.fillStyle = `rgba(255,${Math.round(200 - e.boom * 120)},80,${1 - e.boom})`;
          g.beginPath();
          g.arc(ex, ey, 6 + e.boom * 24, 0, Math.PI * 2);
          g.fill();
        } else {
          g.fillStyle = '#ff5bd1';
          g.beginPath();
          g.moveTo(ex, ey + 10);
          g.lineTo(ex - 12, ey - 6);
          g.lineTo(ex, ey - 2);
          g.lineTo(ex + 12, ey - 6);
          g.closePath();
          g.fill();
        }
      }
      const sx = st.shipX * w;
      const sy = h * 0.88;
      g.fillStyle = '#ffd23f';
      g.beginPath();
      g.moveTo(sx, sy - 16);
      g.lineTo(sx - 12, sy + 10);
      g.lineTo(sx, sy + 4);
      g.lineTo(sx + 12, sy + 10);
      g.closePath();
      g.fill();
      g.fillStyle = `rgba(255,140,40,${0.6 + Math.random() * 0.4})`;
      g.fillRect(sx - 3, sy + 6, 6, 8 + Math.random() * 6);
      g.fillStyle = '#fff';
      g.font = `700 ${Math.round(h * 0.06)}px Orbitron, sans-serif`;
      g.textAlign = 'left';
      g.fillText(`SCORE ${String(Math.floor(time * 137) % 1000000).padStart(6, '0')}`, 10, 20);
    }
    // broadcast scanlines
    g.fillStyle = 'rgba(0,0,0,.12)';
    for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
  });

  return (
    <figure className={`gr ${compact ? 'is-compact' : ''}`} aria-label={t('cine.reel.label')}>
      <div className="gr-screen">
        <canvas ref={canvasRef} className="gr-canvas" aria-hidden="true" />
        <span className="gr-live"><i />{t('cine.reel.live')}</span>
        <span className="gr-genre">{t(`cine.reel.genres.${onAir}`)}</span>
        <span className="gr-glass" aria-hidden="true" />
      </div>
      <figcaption className="gr-tabs" role="tablist" aria-label={t('cine.reel.pick')}>
        {REEL_GENRES.map((g) => (
          <button key={g} type="button" role="tab" aria-selected={onAir === g} className={onAir === g ? 'is-on' : ''} onClick={() => setPinned((p) => (p === g ? null : g))}>
            {t(`cine.reel.genres.${g}`)}
          </button>
        ))}
      </figcaption>
      <p className="gr-note">{t('cine.reel.note')}</p>
    </figure>
  );
}

export default GameReel;
