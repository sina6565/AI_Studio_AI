/* eslint-disable react/no-unknown-property -- three.js/R3F intrinsic props (args, material, …) are not DOM attributes. */
/**
 * The Game World's island, rendered in 3D: a floating grass island over a
 * molten rock base, a stylized robot hero walking the level path between the
 * six checkpoints, spinning coins, blocks and a goal flag.
 *
 * Models: Kenney "Starter Kit 3D Platformer" (CC0) — see
 * public/models/kenney-platformer/LICENSE.txt.
 *
 * The six checkpoint labels stay in the DOM (one accessible <ol>); this scene
 * projects each checkpoint platform to the screen every frame and writes the
 * position into the matching <li> (CSS vars), so labels sit on the island.
 * It never renders while the Game World is off screen.
 */
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Line, useAnimations, useGLTF } from '@react-three/drei';
import * as THREE from 'three';

const BASE = '/models/kenney-platformer/';
const M = {
  island: `${BASE}platform-grass-large-round.glb`,
  pad: `${BASE}platform.glb`,
  float: `${BASE}platform-medium.glb`,
  hero: `${BASE}character.glb`,
  coin: `${BASE}coin.glb`,
  block: `${BASE}block-coin.glb`,
  brick: `${BASE}brick.glb`,
  flag: `${BASE}flag.glb`,
  grass: `${BASE}grass.glb`,
  cloud: `${BASE}cloud.glb`,
};

const ISLAND_SCALE = 1.3;
const TOP = 0.5 * ISLAND_SCALE;

/** The six checkpoints, in path order (world units; the island top is y = TOP). */
export const CHECKPOINTS: [number, number, number][] = [
  [-2.25, TOP, 1.25],
  [-1.15, TOP, -0.95],
  [0.15, TOP, 1.2],
  [1.35, TOP, -0.55],
  [2.55, TOP + 0.8, 0.75],
  [1.35, TOP + 1.55, -1.75],
];
const PAD_H = 0.18;
const FLOATING = [false, false, false, false, true, true];

type StepEls = React.MutableRefObject<(HTMLElement | null)[]>;

function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function Model({ url, ...props }: { url: string } & JSX.IntrinsicElements['group']) {
  const { scene } = useGLTF(url);
  const obj = useMemo(() => scene.clone(true), [scene]);
  return <primitive object={obj} {...props} />;
}

/** Rocky molten underside of the island. */
function Underside() {
  const geo = useMemo(() => {
    const g = new THREE.CylinderGeometry(3.05, 0.35, 2.7, 11, 4, true);
    g.translate(0, -1.35 + 0.02, 0);
    const p = g.attributes.position as THREE.BufferAttribute;
    const r = rng(5);
    const colors = new Float32Array(p.count * 3);
    const key = new Map<string, [number, number]>();
    for (let i = 0; i < p.count; i += 1) {
      const id = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`;
      let j = key.get(id);
      if (!j) {
        j = [0.82 + r() * 0.36, r()];
        key.set(id, j);
      }
      const y = p.getY(i);
      const top = y > -0.05;
      const k = top ? 1 : j[0];
      p.setXYZ(i, p.getX(i) * k, y + (top ? 0 : (j[1] - 0.5) * 0.3), p.getZ(i) * k);
      // Hot cracks glow toward the bottom.
      const heat = THREE.MathUtils.clamp(-y / 2.7, 0, 1);
      const lava = j[1] > 0.72 ? heat : heat * 0.25;
      colors.set([0.2 + lava * 0.9, 0.1 + lava * 0.32, 0.06 + lava * 0.02], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, emissive: '#3a1004', side: THREE.DoubleSide }), []);
  useEffect(() => () => {
    geo.dispose();
    mat.dispose();
  }, [geo, mat]);
  return <mesh geometry={geo} material={mat} scale={[ISLAND_SCALE / 1.3, 1, ISLAND_SCALE / 1.3]} />;
}

function Spinner({ url, position, scale = 1, speed = 1.4, bob = 0.08 }: { url: string; position: [number, number, number]; scale?: number; speed?: number; bob?: number }) {
  const ref = useRef<THREE.Group>(null);
  const ph = useMemo(() => position[0] * 1.7 + position[2], [position]);
  useFrame((s) => {
    const g = ref.current;
    if (!g) return;
    const t = s.clock.elapsedTime;
    g.rotation.y = t * speed + ph;
    g.position.y = position[1] + Math.sin(t * 1.6 + ph) * bob;
  });
  return (
    <group ref={ref} position={position} scale={scale}>
      <Model url={url} />
    </group>
  );
}

/** Hero walking the level path: walk on the island, jump to the floating pads. */
function Hero({ onReach }: { onReach: (i: number) => void }) {
  const group = useRef<THREE.Group>(null);
  const { scene, animations } = useGLTF(M.hero);
  const { actions } = useAnimations(animations, group);
  const plan = useMemo(() => {
    const segs = CHECKPOINTS.slice(0, -1).map((a, i) => {
      const b = CHECKPOINTS[i + 1];
      const from = new THREE.Vector3(a[0], a[1] + PAD_H, a[2]);
      const to = new THREE.Vector3(b[0], b[1] + PAD_H, b[2]);
      const jump = FLOATING[i + 1] || FLOATING[i];
      const dur = jump ? 1.15 : from.distanceTo(to) / 0.85;
      return { from, to, jump, dur };
    });
    return segs;
  }, []);
  const st = useRef({ seg: 0, phase: 'pause' as 'pause' | 'move' | 'rest' | 'out', t0: 0, anim: '' });
  const play = (name: string) => {
    if (st.current.anim === name) return;
    const next = actions[name];
    const prev = st.current.anim ? actions[st.current.anim] : null;
    next?.reset().fadeIn(0.2).play();
    prev?.fadeOut(0.2);
    st.current.anim = name;
  };
  useEffect(() => {
    play('idle');
    onReach(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actions]);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  useFrame((s) => {
    const g = group.current;
    if (!g) return;
    const t = s.clock.elapsedTime;
    const S = st.current;
    if (!S.t0) S.t0 = t;
    const el = t - S.t0;
    const seg = plan[Math.min(S.seg, plan.length - 1)];
    if (S.phase === 'pause') {
      g.position.copy(S.seg < plan.length ? seg.from : plan[plan.length - 1].to);
      g.scale.setScalar(0.78);
      play('idle');
      if (el > 0.9) {
        S.phase = 'move';
        S.t0 = t;
      }
    } else if (S.phase === 'move') {
      const k = Math.min(1, el / seg.dur);
      const e = seg.jump ? k : k * k * (3 - 2 * k) * 0.25 + k * 0.75;
      tmp.lerpVectors(seg.from, seg.to, e);
      if (seg.jump) tmp.y += Math.sin(Math.PI * k) * 0.9;
      g.position.copy(tmp);
      const dx = seg.to.x - seg.from.x;
      const dz = seg.to.z - seg.from.z;
      g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, Math.atan2(dx, dz), 0.2);
      play(seg.jump ? 'jump' : 'walk');
      if (k >= 1) {
        S.seg += 1;
        onReach(S.seg);
        S.t0 = t;
        S.phase = S.seg >= plan.length ? 'rest' : 'pause';
      }
    } else if (S.phase === 'rest') {
      g.position.copy(plan[plan.length - 1].to);
      g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, 0, 0.05);
      play('idle');
      if (el > 3.2) {
        S.phase = 'out';
        S.t0 = t;
      }
    } else {
      // Shrink away at the goal, reappear at the start.
      const k = Math.min(1, el / 0.6);
      g.scale.setScalar(0.78 * (1 - k));
      if (k >= 1) {
        S.seg = 0;
        S.phase = 'pause';
        S.t0 = t;
        onReach(0);
      }
    }
  });
  return (
    <group ref={group} scale={0.78}>
      <primitive object={scene} />
    </group>
  );
}

/** Projects the checkpoints into the DOM list (labels follow the 3D pads). */
function Projector({ stepEls, mobile }: { stepEls: StepEls; mobile: boolean }) {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  const last = useRef<string[]>([]);
  useFrame(() => {
    CHECKPOINTS.forEach((c, i) => {
      const el = stepEls.current[i];
      if (!el) return;
      v.set(c[0], c[1] + PAD_H + 0.05, c[2]).project(camera);
      const x = ((v.x + 1) / 2) * 100;
      const y = ((1 - v.y) / 2) * 100;
      const key = `${x.toFixed(1)}|${y.toFixed(1)}|${size.width}`;
      if (last.current[i] === key) return;
      last.current[i] = key;
      el.style.setProperty('--x', `${x.toFixed(2)}%`);
      el.style.setProperty('--y', `${y.toFixed(2)}%`);
      el.style.setProperty('--mx', `${x.toFixed(2)}%`);
      el.style.setProperty('--my', `${y.toFixed(2)}%`);
      const side = mobile
        ? x > 74 ? 'bl' : x < 26 ? 'br' : i % 2 === 0 ? 'b' : 't'
        : x < 42 ? 'l' : x > 58 ? 'r' : 'b';
      el.dataset.ds = side;
      el.dataset.ms = side;
    });
  });
  return null;
}

function Framing({ mobile }: { mobile: boolean }) {
  const { camera, size } = useThree();
  useLayoutEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    // Portrait phones: let the island fill the width (its rim may kiss the edges).
    const k = mobile ? THREE.MathUtils.clamp(1.05 / aspect, 1, 1.7) : THREE.MathUtils.clamp(1.45 / aspect, 1, 2.3);
    camera.position.set(0, (mobile ? 5.6 : 4.4) * k, 9.4 * k);
    camera.lookAt(0, mobile ? 0.75 : 0.35, 0);
    camera.updateProjectionMatrix();
  }, [camera, size, mobile]);
  return null;
}

function Path() {
  const pts = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(CHECKPOINTS.map((c) => new THREE.Vector3(c[0], c[1] + PAD_H + 0.04, c[2])));
    return curve.getPoints(90);
  }, []);
  const ref = useRef<{ material: { dashOffset: number } } | null>(null);
  useFrame((_, dt) => {
    if (ref.current) ref.current.material.dashOffset -= dt * 0.35;
  });
  return (
    <Line
      ref={ref as never}
      points={pts}
      color="#ffd36b"
      lineWidth={2.2}
      dashed
      dashSize={0.12}
      gapSize={0.16}
      transparent
      opacity={0.9}
    />
  );
}

function Diorama({ stepEls, mobile, onReady, onReach }: { stepEls: StepEls; mobile: boolean; onReady: () => void; onReach: (i: number) => void }) {
  useEffect(() => onReady(), [onReady]);
  const tufts = useMemo(() => {
    const r = rng(31);
    return Array.from({ length: 9 }, () => {
      const a = r() * Math.PI * 2;
      const d = 0.9 + r() * 2.0;
      return [Math.cos(a) * d, TOP, Math.sin(a) * d * 0.95] as [number, number, number];
    });
  }, []);
  const island = useRef<THREE.Group>(null);
  useFrame((s) => {
    if (island.current) island.current.position.y = Math.sin(s.clock.elapsedTime * 0.45) * 0.06;
  });
  return (
    <group ref={island}>
      <Model url={M.island} scale={ISLAND_SCALE} />
      <Underside />
      {CHECKPOINTS.map((c, i) =>
        FLOATING[i] ? (
          <Model key={i} url={M.float} position={[c[0], c[1] - 0.02, c[2]]} scale={[0.36, 0.33, 0.36]} />
        ) : (
          <Model key={i} url={M.pad} position={[c[0], c[1] - 0.02, c[2]]} scale={[0.34, 0.33, 0.34]} />
        ),
      )}
      <Model url={M.flag} position={[CHECKPOINTS[5][0] + 0.28, CHECKPOINTS[5][1] + PAD_H, CHECKPOINTS[5][2] - 0.1]} scale={0.7} rotation={[0, -0.6, 0]} />
      <Path />
      <Spinner url={M.coin} position={[-1.7, TOP + 0.75, 0.15]} scale={0.8} />
      <Spinner url={M.coin} position={[-0.5, TOP + 0.75, 0.15]} scale={0.8} />
      <Spinner url={M.coin} position={[0.8, TOP + 0.75, 0.3]} scale={0.8} />
      <Spinner url={M.coin} position={[2.05, TOP + 1.45, -0.4]} scale={0.8} />
      <Spinner url={M.block} position={[-0.35, TOP + 1.45, -1.75]} scale={0.42} speed={0.25} bob={0.12} />
      <Model url={M.brick} position={[-2.35, TOP, -0.75]} scale={0.42} rotation={[0, 0.3, 0]} />
      <Model url={M.brick} position={[-2.35, TOP + 0.42, -0.75]} scale={0.42} rotation={[0, 0.5, 0]} />
      <Model url={M.brick} position={[-1.9, TOP, -1.25]} scale={0.42} rotation={[0, 0.1, 0]} />
      {tufts.map((p, i) => (
        <Model key={`g${i}`} url={M.grass} position={p} scale={0.7} rotation={[0, i, 0]} />
      ))}
      <Spinner url={M.cloud} position={[-4.1, 1.2, -3.0]} scale={0.8} speed={0.03} bob={0.15} />
      <Spinner url={M.cloud} position={[4.2, 1.6, -3.4]} scale={0.65} speed={-0.025} bob={0.12} />
      <Hero onReach={onReach} />
      <Projector stepEls={stepEls} mobile={mobile} />
    </group>
  );
}

export interface GameDioramaProps {
  /** The six <li> checkpoints, in order; positions are written into them. */
  stepEls: StepEls;
  /** Render only while the Game World is on screen. */
  active: boolean;
  mobile: boolean;
  onReady: () => void;
}

export default function GameDiorama({ stepEls, active, mobile, onReady }: GameDioramaProps) {
  const onReach = (i: number) => {
    stepEls.current.forEach((el, j) => {
      if (el) el.dataset.on = j <= i ? 'true' : 'false';
    });
  };
  return (
    <Canvas
      className="ws-diorama"
      dpr={[1, mobile ? 1.25 : 1.5]}
      frameloop={active ? 'always' : 'never'}
      camera={{ position: [0, 4.4, 9.4], fov: 34, near: 0.1, far: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', stencil: false }}
      style={{ touchAction: 'pan-y', pointerEvents: 'none' }}
      aria-hidden="true"
    >
      <Framing mobile={mobile} />
      <hemisphereLight args={['#ffe6c4', '#3a1206', 0.9]} />
      <directionalLight position={[4, 7, 5]} intensity={1.9} color="#fff1dc" />
      <directionalLight position={[-5, 2, -4]} intensity={1.1} color="#ff7a2a" />
      <pointLight position={[0, -2.2, 0.8]} intensity={9} distance={7} color="#ff5a14" />
      <Suspense fallback={null}>
        <Diorama stepEls={stepEls} mobile={mobile} onReady={onReady} onReach={onReach} />
      </Suspense>
    </Canvas>
  );
}

Object.values(M).forEach((u) => useGLTF.preload(u));
