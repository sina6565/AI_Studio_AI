import React from 'react';
import { WORLD_FX } from '../worldFx';
import type { WorldDef } from '../worlds';
import SectionAtmosphere from './SectionAtmosphere';

/** The world's weather over its scene (see SectionAtmosphere). */
export default function WorldAtmosphere({ world, height }: { world: WorldDef; height: number }) {
  const fx = WORLD_FX[world.id];
  return (
    <SectionAtmosphere
      weather={fx.weather}
      color={world.color}
      light={world.light}
      height={height}
      seed={world.id.length * 13}
      testID={`world-weather-${fx.weather}`}
    />
  );
}
