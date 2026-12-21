import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useCanvasLoop } from '../cinematic/scenes/canvasLoop';
import { laneLevel, LANES, LOOP_SECONDS, type LaneKey } from './audioWave';

/**
 * AUDIO & MUSIC world (2026-12-21 AAA pass): a premium, silent studio view in
 * the spirit of a pro music tool — stage lights sweeping a hazy rock/DJ stage
 * behind a glass timeline with four stem lanes (drums, bass, synth, vocals),
 * a master waveform, a playhead, and three original track cards SINA made.
 * Visual only: nothing here plays sound, and no third-party audio is used.
 */

const COLORS: Record<LaneKey, string> = { drums: '#ff7ad9', bass: '#8a7bff', synth: '#45d6ff', vocals: '#ffd36b' };

export function AudioStudioScene() {
  const { t } = useTranslation();
  const ref = useRef<HTMLCanvasElement>(null);

  useCanvasLoop(ref, (g, w, h, time) => {
    g.clearRect(0, 0, w, h);
    const head = (time % LOOP_SECONDS) / LOOP_SECONDS;
    const rulerH = 16;
    const masterH = Math.max(28, h * 0.26);
    const laneGap = 4;
    const laneH = (h - rulerH - masterH - laneGap * (LANES.length + 1)) / LANES.length;
    const bars = 16;

    // ruler + bar grid
    g.fillStyle = 'rgba(255,255,255,.04)';
    g.fillRect(0, 0, w, rulerH);
    for (let b = 0; b <= bars; b += 1) {
      const x = (b / bars) * w;
      g.fillStyle = b % 4 === 0 ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.1)';
      g.fillRect(x, b % 4 === 0 ? 2 : 8, 1, b % 4 === 0 ? h : rulerH - 8);
    }

    // master waveform (mirrored)
    const mTop = rulerH + laneGap;
    const mMid = mTop + masterH / 2;
    const step = Math.max(2, Math.round(w / 220));
    for (let x = 0; x < w; x += step) {
      const u = x / w;
      const v = LANES.reduce((acc, l) => acc + laneLevel(l, u), 0) / LANES.length;
      const amp = (masterH / 2 - 2) * Math.min(1, 0.15 + v * 1.25);
      const played = u <= head;
      const grad = played ? 'rgba(255,214,140,.95)' : 'rgba(255,255,255,.28)';
      g.fillStyle = grad;
      g.fillRect(x, mMid - amp, step - 1, amp * 2);
    }

    // stem lanes
    LANES.forEach((lane, i) => {
      const top = mTop + masterH + laneGap + i * (laneH + laneGap);
      const mid = top + laneH / 2;
      g.fillStyle = 'rgba(255,255,255,.035)';
      g.fillRect(0, top, w, laneH);
      const c = COLORS[lane];
      for (let x = 0; x < w; x += step) {
        const u = x / w;
        const v = laneLevel(lane, u);
        if (v < 0.02) continue;
        const amp = (laneH / 2 - 2) * v;
        g.globalAlpha = u <= head ? 0.95 : 0.35;
        g.fillStyle = c;
        g.fillRect(x, mid - amp, step - 1, amp * 2);
      }
      g.globalAlpha = 1;
    });

    // playhead with glow
    const px = head * w;
    const glow = g.createLinearGradient(px - 40, 0, px, 0);
    glow.addColorStop(0, 'rgba(255,211,107,0)');
    glow.addColorStop(1, 'rgba(255,211,107,.22)');
    g.fillStyle = glow;
    g.fillRect(px - 40, rulerH, 40, h - rulerH);
    g.fillStyle = '#ffd36b';
    g.fillRect(px - 1, 0, 2, h);
    g.beginPath();
    g.moveTo(px - 6, 0); g.lineTo(px + 6, 0); g.lineTo(px, 8); g.closePath(); g.fill();
  });

  const tracks = ['one', 'two', 'three'] as const;
  return (
    <div className="au" aria-hidden="true">
      <span className="au-haze" />
      <span className="au-beam au-beam-a" />
      <span className="au-beam au-beam-b" />
      <span className="au-beam au-beam-c" />
      <span className="au-rig" />
      <div className="au-daw">
        <div className="au-daw-head">
          <span className="au-rec" />
          <span className="au-now">{t('stage.audio.now')}</span>
          <span className="au-meta" dir="ltr">{t('stage.audio.meta')}</span>
        </div>
        <div className="au-daw-body">
          <ul className="au-lanes">
            <li className="au-lane-master">{t('stage.audio.master')}</li>
            {LANES.map((l) => <li key={l} style={{ ['--lc' as string]: COLORS[l] }}>{t(`stage.audio.lanes.${l}`)}</li>)}
          </ul>
          <div className="au-wave" dir="ltr"><canvas ref={ref} className="st-canvas" /></div>
        </div>
      </div>
      <div className="au-tracks">
        {tracks.map((k, i) => (
          <div key={k} className={`au-track au-track-${k} ${i === 0 ? 'is-on' : ''}`}>
            <span className="au-cover"><span className="au-eq"><i /><i /><i /></span></span>
            <span className="au-track-tx">
              <b>{t(`stage.audio.tracks.${k}.title`)}</b>
              <small>{t(`stage.audio.tracks.${k}.genre`)}</small>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default AudioStudioScene;
