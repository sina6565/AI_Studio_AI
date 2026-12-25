/**
 * SINA Game Library: browser client + three.js loaders. docs/GAME_LIBRARY.md
 *
 * The catalog lives at GET /api/v1/game-library (backend/src/gameLibrary). Files are public,
 * CORS-enabled Hugging Face URLs, so a game can load them straight into three.js:
 *
 *   const lib = createGameLibraryLoaders(renderer);
 *   const [fighter] = (await fetchGameLibrary({ category: 'character', actions: 'punch,kick,hit' })).items;
 *   const model = await lib.loadModel(fighter);
 *   scene.add(model.scene);
 *   model.play('punch', { once: true, then: 'idle' });
 *   // in the frame loop: model.update(deltaSeconds)
 *
 * Every model ships as a plain GLB (Godot 4, Blender, Unity) and, when it pays off, a
 * meshopt-compressed sibling (`files.meshopt`) that loadModel prefers on the web.
 */
import {
  AnimationAction, AnimationClip, AnimationMixer, EquirectangularReflectionMapping, LoopOnce, LoopRepeat,
  MeshStandardMaterial, Object3D, PMREMGenerator, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export type GameLibraryCategory =
  | 'character' | 'prop' | 'environment' | 'vehicle' | 'texture' | 'hdri' | 'sprite' | 'ui' | 'sfx' | 'music' | 'font';
export type GameLibraryKind = 'model' | 'texture' | 'hdri' | 'image' | 'atlas' | 'audio' | 'font';
export const CHARACTER_ACTIONS = ['idle', 'walk', 'run', 'jump', 'punch', 'kick', 'hit', 'death', 'attack', 'shoot', 'crouch'] as const;
export type CharacterAction = (typeof CHARACTER_ACTIONS)[number];

export interface GameLibraryItem {
  id: string;
  name: string;
  kind: GameLibraryKind;
  category: GameLibraryCategory;
  subcategory: string;
  pack: string;
  tags: string[];
  licence: string;
  licenceUrl: string;
  source: string;
  author: string;
  file: string;
  url: string;
  format: string;
  bytes: number;
  preview?: string;
  previewUrl?: string;
  files?: Record<string, string>;
  meshoptBytes?: number;
  animations?: Partial<Record<CharacterAction, string>>;
  clips?: string[];
  rig?: 'skinned' | 'node-hierarchy';
  loop?: boolean;
  resolution?: number;
  scripts?: string[];
  rtl?: boolean;
}

export interface GameLibraryQuery {
  q?: string;
  tag?: string;
  category?: GameLibraryCategory;
  kind?: GameLibraryKind;
  pack?: string;
  /** Comma separated character actions that must all exist, e.g. "punch,kick,hit". */
  actions?: string;
  maxBytes?: number;
  limit?: number;
  offset?: number;
}

export interface GameLibraryPage {
  version: string;
  baseUrl: string;
  total: number;
  limit: number;
  offset: number;
  items: GameLibraryItem[];
}

export function gameLibraryQueryString(query: GameLibraryQuery = {}): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

export async function fetchGameLibrary(query: GameLibraryQuery = {}, apiBase = '/api/v1', fetchImpl: typeof fetch = fetch): Promise<GameLibraryPage> {
  const res = await fetchImpl(`${apiBase.replace(/\/$/, '')}/game-library${gameLibraryQueryString(query)}`);
  const body = await res.json();
  if (!res.ok || !body?.success) throw new Error(body?.error?.message || `game library request failed (${res.status})`);
  return body.data as GameLibraryPage;
}

export async function fetchGameLibraryItem(id: string, apiBase = '/api/v1', fetchImpl: typeof fetch = fetch): Promise<GameLibraryItem> {
  const res = await fetchImpl(`${apiBase.replace(/\/$/, '')}/game-library/items/${encodeURIComponent(id)}`);
  const body = await res.json();
  if (!res.ok || !body?.success) throw new Error(body?.error?.message || `game library item ${id} not found`);
  return body.data as GameLibraryItem;
}

/** The clip name for a canonical action ("punch" -> "attack-melee-right"), with sensible fallbacks. */
export function resolveActionClip(item: Pick<GameLibraryItem, 'animations' | 'clips'>, action: CharacterAction | string): string | undefined {
  const mapped = item.animations?.[action as CharacterAction];
  if (mapped) return mapped;
  const clips = item.clips || [];
  const lower = action.toLowerCase();
  const fallbacks: Record<string, string[]> = {
    run: ['sprint', 'running', 'walk'], punch: ['attack-melee-right', 'attack', 'punch'], kick: ['attack-kick-right', 'kick'],
    hit: ['hit', 'hitreact', 'hit-react', 'death', 'die'], death: ['die', 'death'], jump: ['jump', 'walkjump'], walk: ['walking', 'walk'],
  };
  for (const name of [lower, ...(fallbacks[lower] || [])]) {
    const found = clips.find((c) => c.toLowerCase() === name);
    if (found) return found;
  }
  return undefined;
}

/** Which URL a web runtime should download for a model (meshopt sibling when present). */
export function modelUrlForWeb(item: Pick<GameLibraryItem, 'url' | 'files'>): string {
  return item.files?.meshopt || item.url;
}

/** Credit line for an in-game credits screen (CC0 needs none, but credit is kind). */
export function creditLine(item: Pick<GameLibraryItem, 'name' | 'author' | 'licence' | 'source'>): string {
  return `${item.name} by ${item.author} (${item.licence}) ${item.source}`;
}

export interface PlayOptions { fade?: number; once?: boolean; then?: CharacterAction | string; timeScale?: number }

export interface LibraryModel {
  item: GameLibraryItem;
  scene: Object3D;
  clips: AnimationClip[];
  mixer: AnimationMixer;
  /** Plays a canonical action (or a raw clip name). Returns the action, or undefined if the model lacks it. */
  play(action: CharacterAction | string, options?: PlayOptions): AnimationAction | undefined;
  has(action: CharacterAction | string): boolean;
  update(deltaSeconds: number): void;
}

export interface GameLibraryLoaders {
  gltf: GLTFLoader;
  loadModel(item: GameLibraryItem, options?: { preferMeshopt?: boolean }): Promise<LibraryModel>;
  loadHdri(item: GameLibraryItem, options?: { resolution?: '1k' | '2k'; asBackground?: boolean }): Promise<{ texture: Texture; environment: Texture }>;
  loadMaterial(item: GameLibraryItem, options?: { repeat?: number }): Promise<MeshStandardMaterial>;
  loadFont(item: GameLibraryItem, family?: string): Promise<FontFace>;
  dispose(): void;
}

export const DEFAULT_DRACO_DECODER_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';

export function createGameLibraryLoaders(renderer?: WebGLRenderer, options: { dracoDecoderPath?: string } = {}): GameLibraryLoaders {
  const draco = new DRACOLoader().setDecoderPath(options.dracoDecoderPath || DEFAULT_DRACO_DECODER_PATH);
  const gltf = new GLTFLoader().setCrossOrigin('anonymous').setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
  const textures = new TextureLoader().setCrossOrigin('anonymous');
  const rgbe = new RGBELoader().setCrossOrigin('anonymous');
  const pmrem = renderer ? new PMREMGenerator(renderer) : null;

  async function loadModel(item: GameLibraryItem, opts: { preferMeshopt?: boolean } = {}): Promise<LibraryModel> {
    if (item.kind !== 'model') throw new Error(`${item.id} is not a model`);
    const url = opts.preferMeshopt === false ? item.url : modelUrlForWeb(item);
    const loaded = await gltf.loadAsync(url);
    const scene = loaded.scene;
    scene.name = item.id;
    scene.traverse((o) => { (o as { castShadow?: boolean }).castShadow = true; (o as { receiveShadow?: boolean }).receiveShadow = true; });
    const mixer = new AnimationMixer(scene);
    const clips = loaded.animations;
    let current: AnimationAction | undefined;
    const clipFor = (action: string) => {
      const name = resolveActionClip({ animations: item.animations, clips: clips.map((c) => c.name) }, action);
      return name ? clips.find((c) => c.name === name) : undefined;
    };
    const play = (action: string, o: PlayOptions = {}) => {
      const clip = clipFor(action);
      if (!clip) return undefined;
      const next = mixer.clipAction(clip);
      next.reset();
      next.setLoop(o.once ? LoopOnce : LoopRepeat, o.once ? 1 : Infinity);
      next.clampWhenFinished = Boolean(o.once);
      next.timeScale = o.timeScale ?? 1;
      if (current && current !== next) current.crossFadeTo(next, o.fade ?? 0.15, false);
      next.play();
      current = next;
      if (o.once && o.then) {
        const onDone = (e: { action: AnimationAction }) => {
          if (e.action !== next) return;
          mixer.removeEventListener('finished', onDone);
          play(o.then!, { fade: o.fade });
        };
        mixer.addEventListener('finished', onDone);
      }
      return next;
    };
    return { item, scene, clips, mixer, play, has: (a) => Boolean(clipFor(a)), update: (dt) => mixer.update(dt) };
  }

  async function loadHdri(item: GameLibraryItem, o: { resolution?: '1k' | '2k'; asBackground?: boolean } = {}) {
    if (item.kind !== 'hdri') throw new Error(`${item.id} is not an HDRI`);
    const url = (o.resolution && item.files?.[o.resolution]) || item.url;
    const texture = await rgbe.loadAsync(url);
    texture.mapping = EquirectangularReflectionMapping;
    const environment = pmrem ? pmrem.fromEquirectangular(texture).texture : texture;
    return { texture, environment };
  }

  async function loadMaterial(item: GameLibraryItem, o: { repeat?: number } = {}) {
    if (item.kind !== 'texture') throw new Error(`${item.id} is not a texture set`);
    const files = item.files || { albedo: item.url };
    const load = async (key: string, srgb = false) => {
      if (!files[key]) return null;
      const t = await textures.loadAsync(files[key]);
      t.wrapS = t.wrapT = RepeatWrapping;
      t.repeat.set(o.repeat ?? 1, o.repeat ?? 1);
      if (srgb) t.colorSpace = SRGBColorSpace;
      return t;
    };
    const [map, normalMap, roughnessMap, aoMap, metalnessMap] = await Promise.all([
      load('albedo', true), load('normal'), load('roughness'), load('ao'), load('metalness'),
    ]);
    return new MeshStandardMaterial({
      map: map ?? undefined, normalMap: normalMap ?? undefined, roughnessMap: roughnessMap ?? undefined,
      aoMap: aoMap ?? undefined, metalnessMap: metalnessMap ?? undefined, metalness: metalnessMap ? 1 : 0, roughness: 1,
    });
  }

  async function loadFont(item: GameLibraryItem, family?: string) {
    if (item.kind !== 'font') throw new Error(`${item.id} is not a font`);
    const face = new FontFace(family || item.name, `url(${item.url})`);
    await face.load();
    (document.fonts as unknown as { add(f: FontFace): void }).add(face);
    return face;
  }

  return {
    gltf, loadModel, loadHdri, loadMaterial, loadFont,
    dispose: () => { draco.dispose(); pmrem?.dispose(); },
  };
}
