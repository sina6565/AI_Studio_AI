import type { ImageSourcePropType } from 'react-native';
import type { SectionSound } from './sound/sounds';
import type { WorldId } from './worlds';

/**
 * The seven studio sections as glowing cards on Home (owner's reference mockups, 2026-12-24),
 * the same set and art as the web home (frontend/src/pro/sections.ts). Each has its own
 * orchestral cue and its destination: a world (planet zoom), the Guide (Chat) or the Studio (Image).
 */
export type ProSectionTarget = { kind: 'world'; world: WorldId } | { kind: 'guide' } | { kind: 'studio' };

export interface ProSection {
  id: SectionSound;
  art: ImageSourcePropType;
  color: string;
  target: ProSectionTarget;
}

export const PRO_SECTIONS: ProSection[] = [
  { id: 'chat', art: require('../assets/sections/chat.webp'), color: '#4FC3FF', target: { kind: 'guide' } },
  { id: 'image', art: require('../assets/sections/image.webp'), color: '#FF6FD8', target: { kind: 'studio' } },
  { id: 'video', art: require('../assets/sections/video.webp'), color: '#FF9A3C', target: { kind: 'world', world: 'video' } },
  { id: 'threeD', art: require('../assets/sections/3d.webp'), color: '#A78BFA', target: { kind: 'world', world: 'threeD' } },
  { id: 'game', art: require('../assets/sections/game.webp'), color: '#7C8BFF', target: { kind: 'world', world: 'game' } },
  { id: 'music', art: require('../assets/sections/music.webp'), color: '#FF5FA2', target: { kind: 'world', world: 'audio' } },
  { id: 'web', art: require('../assets/sections/web.webp'), color: '#38A8FF', target: { kind: 'world', world: 'web' } },
];

export const PRO_ART = {
  conductor: require('../assets/sections/hero-conductor.webp') as ImageSourcePropType,
  videoCity: require('../assets/sections/video-city.webp') as ImageSourcePropType,
  ironWarden: require('../assets/sections/iron-warden.webp') as ImageSourcePropType,
  /** Iron Warden art aspect (width / height) and muzzle position (fraction of the image). */
  wardenAspect: 1088 / 732,
  muzzle: { x: 0.655, y: 0.086 },
  filmFrames: [
    require('../assets/showcase/video-scene-chase.webp'),
    require('../assets/showcase/video-scene-titan.webp'),
    require('../assets/showcase/video-scene-fleet.webp'),
    require('../assets/showcase/video-scene-dunes.webp'),
    require('../assets/sections/video.webp'),
  ] as ImageSourcePropType[],
};
