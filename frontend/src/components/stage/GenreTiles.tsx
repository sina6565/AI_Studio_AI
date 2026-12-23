import { useTranslation } from 'react-i18next';

/**
 * GAME world: every genre the builder really makes, as glass tiles that each
 * play a tiny live preview drawn in CSS (no footage, no existing games' art).
 * Mirrors the mobile tiles (mobile/src/components/worldStage/GenreTiles.tsx)
 * and the server registry (backend/src/game/godot/genres/registry.ts).
 */
export const LIVE_GENRES = [
  'arena3d', 'platformer2d', 'topdown_shooter2d', 'runner2d', 'runner3d', 'match3',
  'flyer2d', 'quiz', 'racing2d', 'tower_defense2d', 'slide_puzzle', 'maze', 'memory_pairs',
] as const;
export type LiveGenre = (typeof LIVE_GENRES)[number];

function Motif({ id }: { id: LiveGenre }) {
  switch (id) {
    case 'arena3d':
      return <><i className="gt-floor" /><i className="gt-hero gt-hop" /><i className="gt-coin gt-c1" /><i className="gt-coin gt-c2" /><i className="gt-coin gt-c3" /></>;
    case 'platformer2d':
      return <><i className="gt-plat gt-p1" /><i className="gt-plat gt-p2" /><i className="gt-plat gt-p3" /><i className="gt-hero gt-jump" /></>;
    case 'topdown_shooter2d':
      return <><i className="gt-ship" /><i className="gt-bullet gt-b1" /><i className="gt-bullet gt-b2" /><i className="gt-enemy gt-e1" /><i className="gt-enemy gt-e2" /></>;
    case 'runner2d':
      return <><i className="gt-ground gt-scroll" /><i className="gt-hero gt-run" /><i className="gt-block gt-slide" /></>;
    case 'runner3d':
      return <><i className="gt-lanes" /><i className="gt-hero gt-lane" /><i className="gt-block gt-come" /></>;
    case 'match3':
      return <span className="gt-grid">{Array.from({ length: 9 }, (_, i) => <i key={i} className={`gt-gem g${i % 4}`} />)}</span>;
    case 'flyer2d':
      return <><i className="gt-pipe gt-pipe-a" /><i className="gt-pipe gt-pipe-b" /><i className="gt-bird" /></>;
    case 'quiz':
      return <><i className="gt-q">?</i><i className="gt-opt gt-o1" /><i className="gt-opt gt-o2 is-right" /><i className="gt-opt gt-o3" /></>;
    case 'racing2d':
      return <><i className="gt-track" /><i className="gt-car gt-car-a" /><i className="gt-car gt-car-b" /></>;
    case 'tower_defense2d':
      return <><i className="gt-path" /><i className="gt-tower" /><i className="gt-creep gt-k1" /><i className="gt-creep gt-k2" /><i className="gt-zap" /></>;
    case 'slide_puzzle':
      return <span className="gt-grid gt-slide-grid">{Array.from({ length: 8 }, (_, i) => <i key={i} className={`gt-piece n${i}`} />)}</span>;
    case 'maze':
      return <><i className="gt-wall gt-w1" /><i className="gt-wall gt-w2" /><i className="gt-wall gt-w3" /><i className="gt-walker" /></>;
    case 'memory_pairs':
      return <span className="gt-grid gt-mem-grid">{Array.from({ length: 6 }, (_, i) => <i key={i} className={`gt-card c${i % 3}`} />)}</span>;
    default:
      return null;
  }
}

export function GenreTiles() {
  const { t } = useTranslation();
  return (
    <ul className="gt" aria-label={t('stage.game.genresLabel')} data-testid="genre-tiles">
      {LIVE_GENRES.map((g, i) => (
        <li key={g} className={`gt-tile gt-${g}`} style={{ ['--i' as string]: i }} data-testid={`genre-tile-${g}`}>
          <span className="gt-preview" aria-hidden="true"><Motif id={g} /></span>
          <span className="gt-label">{t(`stage.genres.${g}`)}</span>
        </li>
      ))}
    </ul>
  );
}

export default GenreTiles;
