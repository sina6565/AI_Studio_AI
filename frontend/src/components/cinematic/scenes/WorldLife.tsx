import { useTranslation } from 'react-i18next';
import type { WorldKey } from '../worlds';
import CityLife from './CityLife';
import CharacterTurntable from './CharacterTurntable';
import './scenes.css';

/**
 * Living layer on top of a world's painted scene (v3):
 * WEB + 3D → city life (M. SAFARPOUR billboard tower, traffic, sky train,
 * drones); CHARACTER → the heroine on a rotating turntable. The GAME world's
 * live gameplay monitor sits in its copy column (WorldScene).
 */
export function WorldLife({ world, mode, tall }: { world: WorldKey; mode: 'cinematic' | 'static'; tall: boolean }) {
  const { i18n } = useTranslation();
  const rtl = i18n.language.startsWith('fa');
  if (world === 'web') return <CityLife variant="neon" />;
  if (world === 'threeD') return <CityLife variant="wire" />;
  if (world === 'character') return tall ? null : <CharacterTurntable rtl={rtl} small={mode === 'static'} />;
  return null;
}

export default WorldLife;
