/**
 * Process-wide engine tool layer (lazy). The Godot adapter is registered when
 * the pinned binary is present; otherwise callers fall back to the browser
 * game builders.
 */
import { EngineConfig, godotWebReady, loadEngineConfig } from './config';
import { GodotAdapter } from './adapters/godot/GodotAdapter';
import { ToolRegistry } from './ToolRegistry';

export interface EngineLayer {
  config: EngineConfig;
  registry: ToolRegistry;
  godot: GodotAdapter;
  /** Godot can build and export playable web games on this host. */
  godotWebReady: boolean;
}

let layer: EngineLayer | null = null;

export function getEngineLayer(): EngineLayer {
  if (!layer) layer = createEngineLayer(loadEngineConfig());
  return layer;
}

export function createEngineLayer(config: EngineConfig): EngineLayer {
  const registry = new ToolRegistry();
  const godot = new GodotAdapter(config);
  registry.register(godot);
  return { config, registry, godot, godotWebReady: godotWebReady(config) };
}

/** Tests only. */
export function resetEngineLayer(next?: EngineLayer | null): void {
  layer = next ?? null;
}

export * from './types';
