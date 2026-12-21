import { Suspense, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Billboard, Html, Line, PerformanceMonitor, useTexture } from '@react-three/drei';
import { Bloom, EffectComposer, Noise, Vignette } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import * as THREE from 'three';
import { getGlowTexture } from './glowTexture';
import {
  ORBIT3D, flyEase, labelVisibility, lerp, lerp3, nearness, planetPose, planetPosition, tourSegment,
  type CameraPose, type Vec3,
} from '../../flagship/orbit3d';
import type { OrbitUniverseProps, OrbitWorld } from '../../flagship/orbitTypes';

/**
 * Flagship home universe (WebGL, desktop/laptop). The gold core planet with
 * the black-chrome S and film reel at the centre; the six worlds orbit on a
 * tilted ring. Hover slows the ring and lifts a planet; click flies the camera
 * into it (then the page enters that world); scrolling the hero tours the
 * planets one by one. The DOM poster (GlassOrbit) paints first and stays as
 * the fallback for phones, weak GPUs and reduced motion.
 */

export type { OrbitUniverseProps, OrbitWorld };

const PLANET_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

/** Planet art + limb shading lit from the core + a coloured rim; hover lifts it. */
const PLANET_FRAG = /* glsl */ `
uniform sampler2D map;
uniform vec2 uLight;
uniform vec3 uColor;
uniform float uHover;
uniform float uFade;
varying vec2 vUv;
void main() {
  vec4 tex = texture2D(map, vUv);
  if (tex.a < 0.35) discard;
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float d = dot(normalize(p + 1e-4), uLight) * smoothstep(0.0, 0.9, r);
  float shade = mix(0.5, 1.12, smoothstep(-0.95, 0.75, d));
  float rim = smoothstep(0.78, 0.98, r) * (0.25 + 0.75 * max(d, 0.0));
  vec3 col = tex.rgb * shade * (1.0 + 0.18 * uHover) + uColor * rim * (0.55 + 0.6 * uHover);
  gl_FragColor = vec4(col * uFade, 1.0);
}
`;

/** S emblem: the art plus a slow gold glint sweeping across the chrome. */
const GLINT_FRAG = /* glsl */ `
uniform sampler2D map;
uniform float uTime;
varying vec2 vUv;
void main() {
  vec4 tex = texture2D(map, vUv);
  if (tex.a < 0.4) discard;
  float phase = mod(uTime * 0.16, 1.0) * 3.2 - 0.9;
  float band = exp(-pow((vUv.x + vUv.y * 0.55 - phase) * 6.5, 2.0));
  float lum = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
  vec3 col = tex.rgb * 1.06 + band * vec3(1.0, 0.86, 0.6) * (0.35 + lum) * 0.9;
  gl_FragColor = vec4(col, 1.0);
}
`;

const STAR_VERT = /* glsl */ `
attribute float aSize;
attribute float aPhase;
uniform float uTime;
uniform float uPx;
varying float vTw;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vTw = 0.55 + 0.45 * sin(uTime * (0.6 + aPhase * 1.7) + aPhase * 40.0);
  gl_PointSize = aSize * uPx * (60.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
}
`;
const STAR_FRAG = /* glsl */ `
uniform vec3 uColor;
varying float vTw;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.0, length(c));
  gl_FragColor = vec4(uColor * vTw * a * 1.4, a * vTw);
}
`;

function useSrgb(tex: THREE.Texture | THREE.Texture[]) {
  useMemo(() => {
    for (const t of Array.isArray(tex) ? tex : [tex]) {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      t.needsUpdate = true;
    }
  }, [tex]);
}

function Sky({ src }: { src: string }) {
  const tex = useTexture(src);
  useSrgb(tex);
  return (
    <mesh position={[0, 6, -78]} renderOrder={-10}>
      <planeGeometry args={[176, 98]} />
      <meshBasicMaterial map={tex} color="#9aa3c8" toneMapped={false} depthWrite={false} />
    </mesh>
  );
}

function Stars({ count, px }: { count: number; px: number }) {
  const ref = useRef<THREE.ShaderMaterial>(null);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const phase = new Float32Array(count);
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < count; i += 1) {
      const r = 26 + rnd() * 50;
      const th = rnd() * Math.PI * 2;
      const ph = Math.acos(2 * rnd() - 1);
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      pos[i * 3 + 1] = r * Math.cos(ph) * 0.7;
      pos[i * 3 + 2] = -Math.abs(r * Math.sin(ph) * Math.sin(th)) - 6;
      size[i] = 0.35 + Math.pow(rnd(), 6) * 2.4;
      phase[i] = rnd();
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    return g;
  }, [count]);
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uPx: { value: px }, uColor: { value: new THREE.Color('#e9efff') } }), [px]);
  useFrame((s) => { if (ref.current) ref.current.uniforms.uTime.value = s.clock.elapsedTime; });
  return (
    <points geometry={geo} renderOrder={-5}>
      <shaderMaterial ref={ref} vertexShader={STAR_VERT} fragmentShader={STAR_FRAG} uniforms={uniforms} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  );
}

function Glow({ color, size, opacity }: { color: string; size: number; opacity: number }) {
  const tex = useMemo(() => getGlowTexture(), []);
  return (
    <sprite scale={[size, size, 1]} renderOrder={1}>
      <spriteMaterial map={tex} color={color} transparent opacity={opacity} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </sprite>
  );
}

function Core({ core, emblem }: { core: string; emblem: string }) {
  const [coreTex, sTex] = useTexture([core, emblem]);
  useSrgb([coreTex, sTex]);
  const glint = useRef<THREE.ShaderMaterial>(null);
  const float = useRef<THREE.Group>(null);
  const R = ORBIT3D.coreRadius;
  const sAspect = sTex.image ? (sTex.image as HTMLImageElement).width / (sTex.image as HTMLImageElement).height : 1;
  const uniforms = useMemo(() => ({ map: { value: sTex }, uTime: { value: 0 } }), [sTex]);
  useFrame((s) => {
    if (glint.current) glint.current.uniforms.uTime.value = s.clock.elapsedTime;
    if (float.current) float.current.position.y = 0.25 + Math.sin(s.clock.elapsedTime * 0.7) * 0.08;
  });
  return (
    <group>
      <Glow color="#ffb347" size={R * 5.6} opacity={0.4} />
      <Glow color="#ffe2a6" size={R * 3.1} opacity={0.35} />
      <Billboard>
        <mesh renderOrder={2}>
          <planeGeometry args={[R * 2, R * 2]} />
          <meshBasicMaterial map={coreTex} alphaTest={0.4} color="#f4e2c4" toneMapped={false} />
        </mesh>
        <group ref={float} position={[0, 0.25, 0.9]}>
          <mesh renderOrder={3}>
            <planeGeometry args={[R * 1.5 * sAspect, R * 1.5]} />
            <shaderMaterial ref={glint} vertexShader={PLANET_VERT} fragmentShader={GLINT_FRAG} uniforms={uniforms} />
          </mesh>
        </group>
      </Billboard>
    </group>
  );
}

function Ring() {
  const { points, colors, dust } = useMemo(() => {
    const pts: Vec3[] = [];
    const cols: [number, number, number][] = [];
    const gold = new THREE.Color('#ffcf7a');
    const blue = new THREE.Color('#7fd8ff');
    for (let i = 0; i <= 256; i += 1) {
      const a = (i / 256) * Math.PI * 2;
      const x = Math.cos(a) * ORBIT3D.radius;
      const z = Math.sin(a) * ORBIT3D.radius;
      pts.push([x, -z * ORBIT3D.tilt, z]);
      const near = (z / ORBIT3D.radius + 1) / 2;
      const c = gold.clone().lerp(blue, (Math.cos(a) + 1) / 2 * 0.6).multiplyScalar(0.35 + near * 0.95);
      cols.push([c.r, c.g, c.b]);
    }
    const n = 900;
    const d = new Float32Array(n * 3);
    let seed = 3;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < n; i += 1) {
      const a = rnd() * Math.PI * 2;
      const r = ORBIT3D.radius * (0.86 + rnd() * 0.3);
      const z = Math.sin(a) * r;
      d[i * 3] = Math.cos(a) * r;
      d[i * 3 + 1] = -z * ORBIT3D.tilt + (rnd() - 0.5) * 0.35;
      d[i * 3 + 2] = z;
    }
    return { points: pts, colors: cols, dust: d };
  }, []);
  const dustRef = useRef<THREE.Points>(null);
  useFrame((_, dt) => { if (dustRef.current) dustRef.current.rotation.y += dt * 0.012; });
  return (
    <group>
      <Line points={points} vertexColors={colors} lineWidth={1.6} transparent opacity={0.95} toneMapped={false} />
      <Line points={points.map(([x, y, z]) => [x * 0.9, y * 0.9 - 0.02, z * 0.9] as Vec3)} color="#ffd98f" lineWidth={0.8} dashed dashSize={0.18} gapSize={0.5} transparent opacity={0.45} />
      <points ref={dustRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[dust, 3]} />
        </bufferGeometry>
        <pointsMaterial size={0.05} color="#ffe0a0" transparent opacity={0.7} depthWrite={false} blending={THREE.AdditiveBlending} sizeAttenuation toneMapped={false} />
      </points>
    </group>
  );
}

interface PlanetHandle { group: THREE.Group | null; mat: THREE.ShaderMaterial | null; label: HTMLButtonElement | null; hover: number }

function Planets({ worlds, handles, onPick, onHover }: {
  worlds: OrbitWorld[];
  handles: MutableRefObject<PlanetHandle[]>;
  onPick: (i: number) => void;
  onHover: (i: number) => void;
}) {
  const textures = useTexture(worlds.map((w) => w.planet));
  useSrgb(textures);
  const R = ORBIT3D.planetRadius;
  const mats = useMemo(() => worlds.map((w, i) => ({
    map: { value: textures[i] }, uLight: { value: new THREE.Vector2(0, 1) }, uColor: { value: new THREE.Color(w.color) },
    uHover: { value: 0 }, uFade: { value: 1 },
  })), [worlds, textures]);
  return (
    <>
      {worlds.map((w, i) => (
        <group key={w.key} ref={(g) => { handles.current[i].group = g; }}>
          <Glow color={w.color} size={R * 4.2} opacity={0.42} />
          <Billboard>
            <mesh
              renderOrder={2}
              onPointerOver={(e) => { e.stopPropagation(); onHover(i); }}
              onPointerOut={() => onHover(-1)}
              onClick={(e) => { e.stopPropagation(); onPick(i); }}
            >
              <circleGeometry args={[R, 48]} />
              <shaderMaterial
                ref={(m) => { handles.current[i].mat = m; }}
                vertexShader={PLANET_VERT}
                fragmentShader={PLANET_FRAG}
                uniforms={mats[i]}
                toneMapped={false}
              />
            </mesh>
            <Html center position={[0, -R * 1.42, 0]} zIndexRange={[30, 10]} wrapperClass="ou-label-wrap">
              <button
                type="button"
                className="ou-label"
                style={{ ['--wc' as string]: w.color }}
                ref={(b) => { handles.current[i].label = b; }}
                onClick={() => onPick(i)}
                onFocus={() => onHover(i)}
                onBlur={() => onHover(-1)}
                onPointerEnter={() => onHover(i)}
                onPointerLeave={() => onHover(-1)}
                aria-label={w.aria}
              >
                <span className="ou-label-dot" aria-hidden="true" />
                {w.label}
              </button>
            </Html>
          </Billboard>
        </group>
      ))}
    </>
  );
}

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();

function Director({ worlds, rtl, tourRef, heroShift, hoverRef, flyRef, handles, onEnter }: {
  worlds: OrbitWorld[];
  rtl: boolean;
  tourRef: MutableRefObject<number>;
  heroShift: number;
  hoverRef: MutableRefObject<number>;
  flyRef: MutableRefObject<{ i: number; t0: number; from: CameraPose | null; done: boolean } | null>;
  handles: MutableRefObject<PlanetHandle[]>;
  onEnter: (i: number) => void;
}) {
  const { camera, size } = useThree();
  const cam = camera as THREE.PerspectiveCamera;
  const st = useRef({ angle: 0, speed: 1, v: 0, px: 0, py: 0, tx: 0, ty: 0 });
  const n = worlds.length;

  useEffect(() => {
    const move = (e: PointerEvent) => {
      st.current.tx = (e.clientX / window.innerWidth) * 2 - 1;
      st.current.ty = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, []);

  useFrame((state, rawDt) => {
    const dt = Math.min(0.05, rawDt);
    const s = st.current;
    const fly = flyRef.current;
    // Critically damped follow of the scroll tour (wheel steps never jerk the camera).
    s.v += (tourRef.current - s.v) * (1 - Math.exp(-dt * 5));
    const touring = s.v > 0.02;
    const hovering = hoverRef.current >= 0;
    const targetSpeed = fly || touring || hovering ? 0 : 1;
    s.speed += (targetSpeed - s.speed) * (1 - Math.exp(-dt * (targetSpeed ? 0.8 : 3)));
    s.angle += (dt * s.speed * Math.PI * 2) / ORBIT3D.lapSeconds;
    s.px += (s.tx - s.px) * (1 - Math.exp(-dt * 3));
    s.py += (s.ty - s.py) * (1 - Math.exp(-dt * 3));

    // Planets: place, light from the core, fade the far ones, size labels by depth.
    const aspect = size.width / Math.max(1, size.height);
    const pos: Vec3[] = [];
    tmpB.set(0, 0, 0).project(cam);
    for (let i = 0; i < n; i += 1) {
      const p = planetPosition(i, n, s.angle, rtl);
      pos.push(p);
      const h = handles.current[i];
      if (!h?.group) continue;
      const lift = (h.hover = h.hover + ((hoverRef.current === i ? 1 : 0) - h.hover) * (1 - Math.exp(-dt * 8)));
      h.group.position.set(p[0], p[1] + lift * 0.18, p[2]);
      h.group.scale.setScalar(1 + lift * 0.14);
      const near = nearness(p);
      tmpA.set(p[0], p[1], p[2]).project(cam);
      if (h.mat) {
        const lx = (tmpB.x - tmpA.x) * aspect;
        const ly = tmpB.y - tmpA.y;
        const l = Math.hypot(lx, ly) || 1;
        h.mat.uniforms.uLight.value.set(lx / l, ly / l);
        h.mat.uniforms.uHover.value = lift;
        h.mat.uniforms.uFade.value = 0.62 + 0.38 * near;
      }
      if (h.label) {
        const vis = fly ? 0 : labelVisibility(p) * (1 - Math.min(1, s.v * 1.6));
        h.label.style.opacity = vis.toFixed(3);
        h.label.style.pointerEvents = vis > 0.4 ? 'auto' : 'none';
        h.label.tabIndex = vis > 0.4 ? 0 : -1;
        h.label.dataset.on = hoverRef.current === i ? 'true' : 'false';
      }
    }

    // Camera: overview (framed beside the copy) → scroll tour → click fly-in.
    const heroWeight = 1 - Math.min(1, s.v * 1.4);
    const shift = heroShift * (rtl ? -1 : 1) * heroWeight;
    const overview: CameraPose = {
      pos: [ORBIT3D.overview.pos[0] + s.px * 0.6, ORBIT3D.overview.pos[1] - s.py * 0.35, ORBIT3D.overview.pos[2] * (aspect < 1.5 ? 1.12 : 1)],
      look: [-shift, 0.1, 0],
      fov: ORBIT3D.overview.fov,
    };
    const side = rtl ? -1 : 1;
    const poseAt = (k: number): CameraPose => (k <= 0 ? overview : planetPose(pos[k - 1], 4.9, side));
    const seg = tourSegment(s.v, n);
    const a = poseAt(seg.from);
    const b = poseAt(seg.to);
    let pose: CameraPose = touring
      ? { pos: lerp3(a.pos, b.pos, seg.t), look: lerp3(a.look, b.look, seg.t), fov: lerp(a.fov, b.fov, seg.t) }
      : overview;

    if (fly) {
      if (!fly.from) fly.from = { pos: [cam.position.x, cam.position.y, cam.position.z], look: pose.look, fov: cam.fov };
      const p = pos[fly.i];
      const close = planetPose(p, 1.9, 0);
      const e = flyEase(state.clock.elapsedTime - fly.t0);
      pose = { pos: lerp3(fly.from.pos, close.pos, e), look: lerp3(fly.from.look, p, e), fov: lerp(fly.from.fov, 30, e) };
      if (e >= 1 && !fly.done) {
        fly.done = true;
        onEnter(fly.i);
      }
    }

    cam.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
    cam.lookAt(pose.look[0], pose.look[1], pose.look[2]);
    if (Math.abs(cam.fov - pose.fov) > 0.01) {
      cam.fov = pose.fov;
      cam.updateProjectionMatrix();
    }
  });
  return null;
}

function Ready({ onReady }: { onReady: () => void }) {
  const frames = useRef(0);
  const sent = useRef(false);
  useFrame(() => {
    frames.current += 1;
    if (frames.current === 2 && !sent.current) {
      sent.current = true;
      onReady();
    }
  });
  return null;
}

export default function OrbitUniverse(props: OrbitUniverseProps) {
  const { worlds, core, emblem, sky, rtl, tourRef, active, heroShift, onReady, onHover, onFlyStart, onEnter, controlRef } = props;
  const [low, setLow] = useState(false);
  const handles = useRef<PlanetHandle[]>(worlds.map(() => ({ group: null, mat: null, label: null, hover: 0 })));
  const hoverRef = useRef(-1);
  const flyRef = useRef<{ i: number; t0: number; from: CameraPose | null; done: boolean } | null>(null);
  const clockRef = useRef<THREE.Clock | null>(null);
  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, low ? 1 : 1.75) : 1;

  const hover = (i: number) => {
    if (flyRef.current) return;
    hoverRef.current = i;
    document.body.style.cursor = i >= 0 ? 'pointer' : '';
    onHover(i);
  };
  const pick = (i: number) => {
    if (flyRef.current) return;
    document.body.style.cursor = '';
    flyRef.current = { i, t0: clockRef.current?.elapsedTime ?? 0, from: null, done: false };
    onFlyStart(i);
  };
  useEffect(() => () => { document.body.style.cursor = ''; }, []);
  useEffect(() => {
    if (controlRef) controlRef.current = pick;
  });

  return (
    <Canvas
      className="ou-canvas"
      frameloop={active ? 'always' : 'never'}
      dpr={dpr}
      gl={{ antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false }}
      camera={{ fov: ORBIT3D.overview.fov, position: ORBIT3D.overview.pos, near: 0.1, far: 300 }}
      onCreated={({ gl, clock }) => {
        gl.setClearColor('#04060f');
        clockRef.current = clock;
      }}
    >
      <PerformanceMonitor onDecline={() => setLow(true)} flipflops={2} />
      <Suspense fallback={null}>
        <Sky src={sky} />
        <Stars count={low ? 900 : 2200} px={dpr} />
        <Ring />
        <Core core={core} emblem={emblem} />
        <Planets worlds={worlds} handles={handles} onPick={pick} onHover={hover} />
        <Director worlds={worlds} rtl={rtl} tourRef={tourRef} heroShift={heroShift} hoverRef={hoverRef} flyRef={flyRef} handles={handles} onEnter={onEnter} />
        <Ready onReady={onReady} />
      </Suspense>
      {!low && (
        <EffectComposer multisampling={0} enableNormalPass={false}>
          <Bloom mipmapBlur intensity={0.8} luminanceThreshold={0.7} luminanceSmoothing={0.22} radius={0.7} />
          <Noise premultiply opacity={0.16} blendFunction={BlendFunction.SOFT_LIGHT} />
          <Vignette offset={0.22} darkness={0.72} />
        </EffectComposer>
      )}
    </Canvas>
  );
}
