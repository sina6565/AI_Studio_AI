import { useTranslation } from 'react-i18next';

/**
 * CHARACTER world HUD (owner, 2026-12-19): around the centred character the
 * studio's read-outs come alive — a personality radar that breathes, emotion
 * bars, a voice trace and glass shapes orbiting the turning platform.
 * Pure SVG + CSS (stage.css .chud-*), paused for reduced motion.
 */
export const TRAITS = ['brave', 'kind', 'curious', 'funny', 'calm'] as const;

/** Points of a regular-polygon radar with radius r per axis (0..1) around (cx, cy). */
export function radarPoints(values: number[], cx: number, cy: number, r: number): string {
  const n = values.length;
  return values
    .map((v, i) => {
      const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
      return `${(cx + Math.cos(a) * r * v).toFixed(1)},${(cy + Math.sin(a) * r * v).toFixed(1)}`;
    })
    .join(' ');
}

export function CharacterHud() {
  const { t } = useTranslation();
  const grid = [1, 0.66, 0.33].map((s) => radarPoints(TRAITS.map(() => s), 60, 60, 44));
  return (
    <div className="chud" aria-hidden="true" data-testid="character-hud">
      <div className="chud-orbit">
        <i className="chud-shape chud-tri" />
        <i className="chud-shape chud-hex" />
        <i className="chud-shape chud-ring" />
        <i className="chud-shape chud-dot" />
      </div>

      <div className="chud-card chud-radar">
        <span className="chud-title">{t('stage.character.personality')}</span>
        <svg viewBox="0 0 120 120" width="100%" height="100%">
          {grid.map((p, i) => <polygon key={i} points={p} className="chud-grid" />)}
          <polygon className="chud-shape-a" points={radarPoints([0.9, 0.7, 0.95, 0.6, 0.75], 60, 60, 44)} />
          <polygon className="chud-shape-b" points={radarPoints([0.7, 0.9, 0.75, 0.85, 0.55], 60, 60, 44)} />
        </svg>
      </div>

      <div className="chud-card chud-emotions">
        <span className="chud-title">{t('stage.character.emotions')}</span>
        {['joy', 'surprise', 'focus', 'calm'].map((e, i) => (
          <span key={e} className="chud-bar" style={{ ['--i' as string]: i }}>
            <b>{t(`stage.character.emo.${e}`)}</b><em><u /></em>
          </span>
        ))}
      </div>

      <div className="chud-card chud-voice">
        <span className="chud-title">{t('stage.character.voice')}</span>
        <svg viewBox="0 0 120 28" width="100%" height="28" preserveAspectRatio="none">
          <path className="chud-wave" d="M0 14 Q 7.5 2 15 14 T 30 14 T 45 14 T 60 14 T 75 14 T 90 14 T 105 14 T 120 14" />
        </svg>
      </div>
    </div>
  );
}

export default CharacterHud;
