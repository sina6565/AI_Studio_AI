/* eslint-disable react/no-unknown-property -- three.js/R3F intrinsic props (args, material, …) are not DOM attributes. */
import { Suspense, type ReactNode, useEffect, useMemo, useRef, useState, type ElementRef } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Html, PerformanceMonitor, Stars } from '@react-three/drei';
import { Bloom, ChromaticAberration, EffectComposer, Noise, Vignette } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import * as THREE from 'three';
import {
  ATMO_FRAG, ATMO_VERT, CORE_FRAG, NEBULA_FRAG, NEBULA_VERT, PLANET_FRAG, PLANET_VERT,
  HORIZON_FRAG, PRING_FRAG, PRING_VERT, RING_BAND_FRAG, RING_BAND_VERT, RING_POINTS_FRAG, RING_POINTS_VERT,
} from './shaders';
import { ORBIT_RADIUS, ORBIT_SPEED, PLANET_KIND_INDEX, WORLDS } from '../worlds';
import {
  DIVE_END, GLOW_CALM, HERO_HOLD, WORLD_COUNT, clamp01, damp, easeInOutCubic, formationGlow,
  heroOpacity, journey, portraitFit, smoothstep, worldIndexAt, worldLocal,
} from '../journey';
import { Debris, DispersalDust, FormationHaze, ShootingStar, TwinkleStars, ageNow } from './SpaceLife';
import FilmReel from './FilmReel';
import { dollyTarget, focusStore, planetFocusScale } from '../focus';

const CORE_RADIUS = 2;
const ORBIT_TILT = 0.2;
const RING_TILT = new THREE.Euler(0.3, 0, 0.16);
const UP = new THREE.Vector3(0, 1, 0);
/** One distant sun (upper-left, in front) lights every body, so each planet
 *  shows a real day side, terminator and night side from the hero camera. */
const SUN = new THREE.Vector3(-0.86, 0.36, 0.42).normalize();
/** Viewport-dependent layout, written by the camera rig, read by the planets. */
const layout = { planetScale: 1, coreScale: 1, coreTilt: 0 };
/** Portrait hero framing: the camera looks down on the orbit plane by this
 *  much, and planets / core are enlarged so each world reads on a phone. */
const PORTRAIT_ELEVATION = THREE.MathUtils.degToRad(44);
const PORTRAIT_PLANET_SCALE = 1.9;
const PORTRAIT_CORE_SCALE = 1.35;

/** Scales the core, its film reel and its inner rings with the viewport layout. */
function CoreScale({ children }: { children: ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!g.current) return;
    if (g.current.scale.x !== layout.coreScale) g.current.scale.setScalar(layout.coreScale);
    g.current.rotation.x = -layout.coreTilt;
  });
  return <group ref={g}>{children}</group>;
}

/** World-space position of planet i at time t (orbit is shared by rig and planets). */
function orbitPos(i: number, t: number, out: THREE.Vector3): THREE.Vector3 {
  const a = WORLDS[i].angle + t * ORBIT_SPEED;
  const x = Math.cos(a) * ORBIT_RADIUS;
  const z = Math.sin(a) * ORBIT_RADIUS;
  // Tilt the orbit plane around X so far planets sit higher (like the reference).
  out.set(x, -z * Math.sin(ORBIT_TILT) + Math.sin(i * 1.9) * 0.35, z * Math.cos(ORBIT_TILT));
  return out;
}

interface Quality {
  mobile: boolean;
  lowEnd: boolean;
  octaves: number;
  ringParticles: number;
  stars: number;
  segments: number;
  dust: number;
  twinkles: number;
  debris: number;
}

/** 0 → 1 while the core forms, used to fade things in. */
const formIn = (age: number): number => smoothstep(0, 1.6, age);
/** 1 at the formation peak, 0 once the glow has calmed down. */
const glowExcess = (age: number): number => Math.max(0, (formationGlow(age) - GLOW_CALM) / (1 - GLOW_CALM));

function Nebula({ q }: { q: Quality }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: NEBULA_VERT,
        fragmentShader: NEBULA_FRAG,
        uniforms: { uTime: { value: 0 } },
        defines: { OCTAVES: q.mobile ? 3 : 4 },
        side: THREE.BackSide,
        depthWrite: false,
      }),
    [q.mobile],
  );
  useFrame((s) => {
    mat.uniforms.uTime.value = s.clock.elapsedTime;
  });
  return (
    <mesh material={mat} renderOrder={-10}>
      <sphereGeometry args={[150, 48, 32]} />
    </mesh>
  );
}

function Core({ q }: { q: Quality }) {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: PLANET_VERT,
        fragmentShader: CORE_FRAG,
        uniforms: { uTime: { value: 0 }, uSun: { value: SUN } },
        defines: { OCTAVES: q.octaves },
      }),
    [q.octaves],
  );
  const atmo = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: ATMO_VERT,
        fragmentShader: ATMO_FRAG,
        uniforms: {
          uColor: { value: new THREE.Color('#ffae3d') },
          uSun: { value: SUN },
          uStrength: { value: 1.6 },
          uEdge: { value: 0.42 },
        },
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );
  const group = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  useFrame((s, dt) => {
    mat.uniforms.uTime.value = s.clock.elapsedTime;
    if (ref.current) ref.current.rotation.y += dt * 0.01;
    // Strong glow while the core forms, then it calms down (the haze carries it outward).
    const age = ageNow();
    const g = formationGlow(age);
    atmo.uniforms.uStrength.value = 0.6 + 2.4 * g;
    if (light.current) light.current.intensity = 1.5 + 1.7 * g;
    group.current?.scale.setScalar(0.93 + 0.07 * formIn(age));
  });
  return (
    <group ref={group}>
      <mesh ref={ref} material={mat}>
        <sphereGeometry args={[CORE_RADIUS, q.segments, q.segments]} />
      </mesh>
      <mesh material={atmo} scale={1.1}>
        <sphereGeometry args={[CORE_RADIUS, 48, 48]} />
      </mesh>
      <pointLight ref={light} color="#ffb04a" intensity={2.4} distance={0} decay={0} />
    </group>
  );
}

function RingSystem({ q }: { q: Quality }) {
  const { gl } = useThree();
  const points = useMemo(() => {
    const n = q.ringParticles;
    const radius = new Float32Array(n);
    const angle = new Float32Array(n);
    const y = new Float32Array(n);
    const size = new Float32Array(n);
    const hue = new Float32Array(n);
    const speed = new Float32Array(n);
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < n; i += 1) {
      const band = rnd();
      let r: number;
      if (band < 0.5) r = 2.55 + Math.pow(rnd(), 1.4) * 0.9;
      else if (band < 0.88) r = 3.5 + rnd() * 1.1;
      else r = 4.75 + rnd() * 0.45;
      radius[i] = r;
      angle[i] = rnd() * Math.PI * 2;
      y[i] = (rnd() - 0.5) * 0.08 * r * 0.4;
      size[i] = 0.5 + Math.pow(rnd(), 3) * 2.6;
      hue[i] = r > 4.7 ? 0.9 + rnd() * 0.1 : rnd() * 0.85;
      speed[i] = 0.05 / Math.pow(r, 1.5);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('aRadius', new THREE.BufferAttribute(radius, 1));
    geo.setAttribute('aAngle', new THREE.BufferAttribute(angle, 1));
    geo.setAttribute('aY', new THREE.BufferAttribute(y, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aHue', new THREE.BufferAttribute(hue, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 6);
    const mat = new THREE.ShaderMaterial({
      vertexShader: RING_POINTS_VERT,
      fragmentShader: RING_POINTS_FRAG,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: gl.getPixelRatio() }, uOpacity: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geo, mat };
  }, [q.ringParticles, gl]);

  const bands = useMemo(
    () =>
      [
        { inner: 2.45, outer: 3.4, mid: 2.92, width: 0.32, color: '#ffb347', seed: 1.3, opacity: 0.75, speed: 0.012 },
        { inner: 3.35, outer: 4.6, mid: 3.95, width: 0.42, color: '#ff7a1a', seed: 4.1, opacity: 0.85, speed: 0.008 },
        { inner: 4.55, outer: 5.35, mid: 4.95, width: 0.2, color: '#4aa3ff', seed: 8.7, opacity: 0.55, speed: -0.006 },
      ].map((b) => ({
        geo: new THREE.RingGeometry(b.inner, b.outer, q.mobile ? 128 : 256, 1),
        mat: new THREE.ShaderMaterial({
          vertexShader: RING_BAND_VERT,
          fragmentShader: RING_BAND_FRAG,
          uniforms: {
            uColor: { value: new THREE.Color(b.color) },
            uMid: { value: b.mid },
            uWidth: { value: b.width },
            uTime: { value: 0 },
            uSeed: { value: b.seed },
            uOpacity: { value: b.opacity },
            uSpeed: { value: b.speed },
          },
          defines: { OCTAVES: q.mobile ? 3 : 4 },
          side: THREE.DoubleSide,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      })),
    [q.mobile],
  );

  const baseOpacity = useMemo(() => bands.map((b) => b.mat.uniforms.uOpacity.value as number), [bands]);
  useFrame((s) => {
    const t = s.clock.elapsedTime;
    const age = ageNow();
    // Rings gather in as the core forms, blaze at the peak, then settle softer.
    const level = formIn(age) * (0.5 + 0.5 * glowExcess(age));
    points.mat.uniforms.uTime.value = t;
    points.mat.uniforms.uOpacity.value = level;
    bands.forEach((b, i) => {
      b.mat.uniforms.uTime.value = t;
      b.mat.uniforms.uOpacity.value = baseOpacity[i] * (0.4 + 0.6 * level);
    });
  });

  return (
    <group rotation={RING_TILT}>
      <points geometry={points.geo} material={points.mat} frustumCulled={false} />
      {bands.map((b, i) => (
        <mesh key={i} geometry={b.geo} material={b.mat} rotation={[-Math.PI / 2, 0, 0]} />
      ))}
    </group>
  );
}

function PlanetRing({ index }: { index: number }) {
  const w = WORLDS[index];
  const ring = w.ring;
  const res = useMemo(() => {
    if (!ring) return null;
    const geo = new THREE.RingGeometry(w.radius * ring.inner, w.radius * ring.outer, 160, 1);
    const mat = new THREE.ShaderMaterial({
      vertexShader: PRING_VERT,
      fragmentShader: PRING_FRAG,
      uniforms: {
        uColor: { value: new THREE.Color(ring.colors[0]) },
        uColor2: { value: new THREE.Color(ring.colors[1]) },
        uSun: { value: SUN },
        uCenter: { value: new THREE.Vector3() },
        uPlanetR: { value: w.radius },
        uInner: { value: w.radius * ring.inner },
        uOuter: { value: w.radius * ring.outer },
        uSeed: { value: index * 1.7 + 0.3 },
      },
      defines: { OCTAVES: 4 },
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    return { geo, mat };
  }, [ring, w.radius, index]);
  const mesh = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (!res || !mesh.current?.parent) return;
    const g = mesh.current.parent;
    g.getWorldPosition(res.mat.uniforms.uCenter.value);
    res.mat.uniforms.uPlanetR.value = w.radius * g.getWorldScale(tmpScale).x;
  });
  if (!res) return null;
  return <mesh ref={mesh} geometry={res.geo} material={res.mat} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2} />;
}
const tmpScale = new THREE.Vector3();

function WorldPlanet({ index, q, label: labelText }: { index: number; q: Quality; label: string }) {
  const w = WORLDS[index];
  const focusK = useRef(1);
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Mesh>(null);
  const label = useRef<HTMLDivElement>(null);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const tmp2 = useMemo(() => new THREE.Vector3(), []);
  const tmp3 = useMemo(() => new THREE.Vector3(), []);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: PLANET_VERT,
        fragmentShader: PLANET_FRAG,
        uniforms: {
          uDeep: { value: new THREE.Color(w.surface[0]) },
          uMid: { value: new THREE.Color(w.surface[1]) },
          uHigh: { value: new THREE.Color(w.surface[2]) },
          uAtmo: { value: new THREE.Color(w.color) },
          uNight: { value: new THREE.Color(w.night) },
          uSun: { value: SUN },
          uKind: { value: PLANET_KIND_INDEX[w.kind] },
          uTime: { value: 0 },
          uSeed: { value: index * 3.7 + 1.1 },
          uBoost: { value: 1 },
        },
        defines: q.lowEnd ? { OCTAVES: q.octaves, LOWEND: 1 } : { OCTAVES: q.octaves },
      }),
    [w, index, q.octaves, q.lowEnd],
  );
  const atmo = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: ATMO_VERT,
        fragmentShader: ATMO_FRAG,
        uniforms: {
          uColor: { value: new THREE.Color(w.color) },
          uSun: { value: SUN },
          uStrength: { value: w.kind === 'rocky' ? 0.9 : 1.5 },
          uEdge: { value: 0.36 },
        },
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    [w],
  );

  useFrame((s, dt) => {
    const t = s.clock.elapsedTime;
    mat.uniforms.uTime.value = t;
    orbitPos(index, t, tmp);
    const f = focusStore.get();
    const target = planetFocusScale(f.hovered === index, f.selected === index);
    focusK.current = damp(focusK.current, target, 8, Math.min(dt, 0.05));
    atmo.uniforms.uStrength.value = (w.kind === 'rocky' ? 0.9 : 1.5) * (1 + (focusK.current - 1) * 6);
    if (group.current) {
      group.current.position.copy(tmp);
      group.current.scale.setScalar(layout.planetScale * focusK.current);
    }
    // Slow axial spin (a "day" lasts a couple of minutes).
    if (body.current) body.current.rotation.y += dt * 0.045;
    if (label.current) {
      // Hide the label while its planet passes behind the core.
      const cam = s.camera.position;
      const toP = tmp2.copy(tmp).sub(cam);
      const dP = toP.length();
      const dC = cam.length();
      const ang = toP.normalize().angleTo(tmp3.copy(cam).multiplyScalar(-1).normalize());
      const hidden = dP > dC && ang < Math.asin(Math.min(1, (CORE_RADIUS * 1.25) / dC));
      const o = hidden ? 0 : heroOpacity(journey.smooth);
      label.current.style.opacity = String(o);
      label.current.style.visibility = o < 0.02 ? 'hidden' : 'visible';
      label.current.dataset.focus = f.selected === index ? 'selected' : f.hovered === index ? 'hover' : 'rest';
    }
  });

  const seg = q.segments;
  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (journey.smooth > 0.3) return;
    focusStore.hover(index);
    document.body.style.cursor = 'pointer';
  };
  const out = () => {
    focusStore.unhover(index);
    document.body.style.cursor = '';
  };
  const pick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (journey.smooth > 0.3) return;
    focusStore.select(focusStore.get().selected === index ? -1 : index);
  };
  return (
    <group ref={group}>
      <group rotation={[0.12, 0, w.tilt]}>
        <mesh ref={body} material={mat} onPointerOver={over} onPointerOut={out} onClick={pick}>
          <sphereGeometry args={[w.radius, seg, Math.round(seg * 0.75)]} />
        </mesh>
        <PlanetRing index={index} />
      </group>
      <mesh material={atmo} scale={1.07}>
        <sphereGeometry args={[w.radius, 40, 30]} />
      </mesh>
      <Html center position={[0, -w.radius * 1.38, 0]} zIndexRange={[5, 0]}>
        <div
          ref={label}
          className="cosmos-planet-label"
          style={{ ['--wc' as string]: w.color }}
          onPointerEnter={() => focusStore.hover(index)}
          onPointerLeave={() => focusStore.unhover(index)}
          onClick={() => {
            if (journey.smooth <= 0.3) focusStore.select(focusStore.get().selected === index ? -1 : index);
          }}
        >
          {labelText}
        </div>
      </Html>
    </group>
  );
}

interface Pose {
  pos: THREE.Vector3;
  look: THREE.Vector3;
}

function CameraRig() {
  const { camera, size } = useThree();
  const tmp = useMemo(
    () => ({
      p: new THREE.Vector3(),
      d: new THREE.Vector3(),
      n: new THREE.Vector3(),
      tan: new THREE.Vector3(),
      a: { pos: new THREE.Vector3(), look: new THREE.Vector3() } as Pose,
      b: { pos: new THREE.Vector3(), look: new THREE.Vector3() } as Pose,
      pos: new THREE.Vector3(),
      look: new THREE.Vector3(),
      curLook: new THREE.Vector3(0, 0.3, 0),
      mid: new THREE.Vector3(),
    }),
    [],
  );
  const started = useRef(false);
  const focusK = useRef(0);
  const sel = useRef(0);
  const baseFov = useRef((camera as THREE.PerspectiveCamera).fov);

  const heroPose = (out: Pose) => {
    const aspect = size.width / Math.max(1, size.height);
    const halfTan = Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov / 2));
    const shift = journey.frameShift;
    if (aspect < 1) {
      // Portrait: fit the whole orbit (planets + halos) inside the width with a
      // small margin. The view looks down on the plane (PORTRAIT_ELEVATION) so
      // the orbit opens into a tall ellipse that fills the band between the
      // header and the headline, and the planets are enlarged (layout) so each
      // reads as a tappable world on a 390px screen.
      // Ringed worlds reach further than their sphere, so leave room for the rings.
      const el = PORTRAIT_ELEVATION;
      const reach = ORBIT_RADIUS + 1.25 * layout.planetScale;
      // Seen from above, the orbit's depth becomes height; planets and labels add to it.
      const verticalHalf = ORBIT_RADIUS * Math.sin(el + ORBIT_TILT) + 1.5 * layout.planetScale;
      const { dist, center } = portraitFit({ reach, verticalHalf, halfTan, aspect, top: journey.stageTop, bottom: journey.stageBottom });
      out.pos.set(journey.pointerX * 0.3, dist * Math.sin(el) + journey.pointerY * 0.2, dist * Math.cos(el));
      // Aim so the core sits in the middle of the free band.
      const pitch = el + Math.atan((0.5 - center) * 2 * halfTan);
      out.look.set(0, out.pos.y - Math.sin(pitch) * dist, out.pos.z - Math.cos(pitch) * dist);
      return;
    }
    // Closer than v1 so the core and planets fill the stage like the key art.
    const dist = Math.max(26.5, 10.4 / (halfTan * Math.min(aspect, 1.6)));
    out.pos.set(shift * 0.6 + journey.pointerX * 0.45, 3.1 + journey.pointerY * 0.3, dist);
    out.look.set(shift, -2.2, 0);
  };
  const divePose = (out: Pose) => {
    out.pos.set(0.15, 0.55, CORE_RADIUS * layout.coreScale + 0.55);
    out.look.set(0, 0.1, 0);
  };
  const holdPose = (i: number, t: number, push: number, out: Pose) => {
    const w = WORLDS[i];
    orbitPos(i, t, tmp.p);
    // Hover on the core side of the planet, above it, looking outward: the core
    // sits behind the camera and the world rises against deep space.
    tmp.n.copy(tmp.p).setY(0).normalize();
    tmp.tan.set(-tmp.n.z, 0, tmp.n.x);
    if (tmp.tan.z < 0) tmp.tan.multiplyScalar(-1);
    tmp.d.copy(tmp.n).multiplyScalar(-0.75).addScaledVector(UP, 0.8).addScaledVector(tmp.tan, 0.25).normalize();
    const aspect = size.width / Math.max(1, size.height);
    const portrait = aspect < 1 ? 1.25 : 1;
    const r = w.radius * layout.planetScale;
    out.pos.copy(tmp.p).addScaledVector(tmp.d, r * 2.5 * push * portrait);
    // Keep the world's planet clearly in frame, rising behind the content.
    out.look.copy(tmp.p).addScaledVector(UP, r * (w.lookLift ?? 1.75));
  };

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 1 / 20);
    const aspectNow = size.width / Math.max(1, size.height);
    layout.planetScale = aspectNow < 1 ? PORTRAIT_PLANET_SCALE : 1.08;
    layout.coreScale = aspectNow < 1 ? PORTRAIT_CORE_SCALE : 1;
    // Looking down from the portrait camera, tilt the core (and its film reel) up
    // towards the lens so the SINA mark still reads face-on. Fades out with the dive.
    layout.coreTilt = aspectNow < 1 ? Math.max(0, PORTRAIT_ELEVATION - 0.22) * (1 - smoothstep(HERO_HOLD, 1, journey.smooth)) : 0;
    const time = state.clock.elapsedTime;
    const u = journey.smooth;
    const { a, b, pos, look } = tmp;

    if (u < DIVE_END) {
      heroPose(a);
      divePose(b);
      const k = easeInOutCubic(clamp01((u - HERO_HOLD) / (DIVE_END - HERO_HOLD)));
      pos.lerpVectors(a.pos, b.pos, k);
      pos.x += Math.sin(Math.PI * k) * 1.6;
      look.lerpVectors(a.look, b.look, k);
      // Hover/tap focus: dolly towards the picked planet while still in the hero.
      const picked = focusStore.get().selected;
      if (picked >= 0) sel.current = picked;
      focusK.current = damp(focusK.current, picked >= 0 && u < 0.35 ? 1 : 0, 2.6, dt);
      if (focusK.current > 0.001) {
        orbitPos(sel.current, time, tmp.p);
        const r = WORLDS[sel.current].radius * layout.planetScale * 1.18;
        const aspect = size.width / Math.max(1, size.height);
        // Far enough that the planet (and its ring) sits in the free stage between the focus card and the sign-in panel.
        const d = dollyTarget([tmp.p.x, tmp.p.y, tmp.p.z], [a.pos.x, a.pos.y, a.pos.z], r, aspect < 1 ? 9 : 14);
        const fk = easeInOutCubic(focusK.current);
        pos.lerp(tmp.mid.set(...d.pos), fk);
        look.lerp(tmp.n.set(...d.look), fk);
      }
    } else {
      const i = Math.min(WORLD_COUNT - 1, Math.max(0, worldIndexAt(u)));
      const t = worldLocal(u, i);
      if (i === 0) divePose(a);
      else holdPose(i - 1, time, 0.9, a);
      const push = 1 - 0.1 * smoothstep(0.34, 1, Math.min(t, 1)) + 0.25 * smoothstep(1.0, 1.4, t);
      holdPose(i, time, push, b);
      const k = easeInOutCubic(clamp01(t / 0.34));
      pos.lerpVectors(a.pos, b.pos, k);
      // Arc outward and upward so travel never cuts through the core.
      tmp.mid.addVectors(a.pos, b.pos).multiplyScalar(0.5);
      tmp.mid.y = 0;
      if (tmp.mid.lengthSq() > 1e-4) tmp.mid.normalize();
      const arc = Math.sin(Math.PI * k);
      pos.addScaledVector(tmp.mid, arc * 3.2);
      pos.y += arc * 1.8;
      look.lerpVectors(a.look, b.look, k);
      pos.x += journey.pointerX * 0.12;
      pos.y += journey.pointerY * 0.08;
    }

    if (!started.current) {
      camera.position.copy(pos);
      tmp.curLook.copy(look);
      started.current = true;
    } else {
      camera.position.x = damp(camera.position.x, pos.x, 5, dt);
      camera.position.y = damp(camera.position.y, pos.y, 5, dt);
      camera.position.z = damp(camera.position.z, pos.z, 5, dt);
      tmp.curLook.x = damp(tmp.curLook.x, look.x, 5, dt);
      tmp.curLook.y = damp(tmp.curLook.y, look.y, 5, dt);
      tmp.curLook.z = damp(tmp.curLook.z, look.z, 5, dt);
    }
    // Longer lens in the hero (flatter, key-art framing), widening for the dive.
    const cam = camera as THREE.PerspectiveCamera;
    const heroFov = aspectNow < 1 ? baseFov.current : 27;
    const fov = THREE.MathUtils.lerp(heroFov, baseFov.current, smoothstep(HERO_HOLD, 1.5, u));
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    camera.lookAt(tmp.curLook);
  });
  return null;
}

/** Pauses rendering whenever the page says the journey is off-screen or hidden. */
function FrameGate({ onChange }: { onChange: (on: boolean) => void }) {
  useEffect(() => {
    let last = true;
    const id = window.setInterval(() => {
      const on = journey.active && !document.hidden;
      if (on !== last) {
        last = on;
        onChange(on);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [onChange]);
  return null;
}

/**
 * Film look. Bloom follows the formation glow (strong while the core forms,
 * calmer after); vignette, a whisper of lens fringing and fine film grain on
 * capable screens. Phones get bloom + vignette only, at no MSAA.
 */
function PostFX({ lite }: { lite: boolean }) {
  const bloom = useRef<ElementRef<typeof Bloom>>(null);
  const caOffset = useMemo(() => new THREE.Vector2(0.0007, 0.0005), []);
  useFrame(() => {
    const b = bloom.current as unknown as { intensity: number } | null;
    if (b) b.intensity = (lite ? 0.55 : 0.6) + 0.95 * formationGlow(ageNow());
  });
  if (lite) {
    return (
      <EffectComposer multisampling={0}>
        <Bloom ref={bloom} mipmapBlur intensity={0.8} luminanceThreshold={0.66} luminanceSmoothing={0.25} radius={0.65} />
        <Vignette offset={0.3} darkness={0.7} />
      </EffectComposer>
    );
  }
  return (
    <EffectComposer multisampling={4}>
      <Bloom ref={bloom} mipmapBlur intensity={0.95} luminanceThreshold={0.6} luminanceSmoothing={0.25} radius={0.75} />
      <ChromaticAberration offset={caOffset} radialModulation modulationOffset={0.45} blendFunction={BlendFunction.NORMAL} />
      <Noise premultiply opacity={0.32} blendFunction={BlendFunction.SOFT_LIGHT} />
      <Vignette offset={0.26} darkness={0.72} />
    </EffectComposer>
  );
}

/** Golden light trail along the planets' own orbit, so worlds ride on light. */
function OrbitTrail({ q }: { q: Quality }) {
  const res = useMemo(() => {
    const geo = new THREE.RingGeometry(ORBIT_RADIUS - 0.7, ORBIT_RADIUS + 0.7, q.mobile ? 160 : 320, 1);
    const mk = (color: string, width: number, opacity: number, seed: number, speed: number) =>
      new THREE.ShaderMaterial({
        vertexShader: RING_BAND_VERT,
        fragmentShader: RING_BAND_FRAG,
        uniforms: {
          uColor: { value: new THREE.Color(color) },
          uMid: { value: ORBIT_RADIUS },
          uWidth: { value: width },
          uTime: { value: 0 },
          uSeed: { value: seed },
          uOpacity: { value: opacity },
          uSpeed: { value: speed },
        },
        defines: { OCTAVES: q.mobile ? 3 : 4 },
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
    return { geo, mats: [mk('#ffb347', 0.16, 0.9, 2.2, 0.01), mk('#ff8a1f', 0.42, 0.35, 5.1, -0.006)] };
  }, [q.mobile]);
  const base = useMemo(() => res.mats.map((m) => m.uniforms.uOpacity.value as number), [res]);
  useFrame((s) => {
    const age = ageNow();
    const o = formIn(age) * (1 - smoothstep(0.9, 1.5, journey.smooth));
    res.mats.forEach((m, i) => {
      m.uniforms.uTime.value = s.clock.elapsedTime;
      m.uniforms.uOpacity.value = base[i] * o;
    });
  });
  return (
    <group rotation={[ORBIT_TILT, 0, 0]}>
      {res.mats.map((m, i) => (
        <mesh key={i} geometry={res.geo} material={m} rotation={[-Math.PI / 2, 0, 0]} />
      ))}
    </group>
  );
}

/** Depth of the horizon world: its limb sits just under the Watch Promo button, clear of the subtitle. */
const HORIZON_Y = -67.6;

/** A vast world below the stage: its lit limb is the horizon under the headline. */
function Horizon({ q }: { q: Quality }) {
  const group = useRef<THREE.Group>(null);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: ATMO_VERT,
        fragmentShader: HORIZON_FRAG,
        uniforms: { uTime: { value: 0 } },
        defines: { OCTAVES: q.lowEnd ? 3 : 4 },
      }),
    [q.lowEnd],
  );
  const atmo = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: ATMO_VERT,
        fragmentShader: ATMO_FRAG,
        uniforms: {
          uColor: { value: new THREE.Color('#ffa83a') },
          uSun: { value: new THREE.Vector3(0, 1, 0.3).normalize() },
          uStrength: { value: 1.6 },
          uEdge: { value: 0.22 },
        },
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );
  useFrame((s) => {
    mat.uniforms.uTime.value = s.clock.elapsedTime;
    if (group.current) {
      // Portrait framing looks down on the system, so the limb would cut through it.
      group.current.visible = journey.smooth < 1.25 && s.size.width >= s.size.height;
      group.current.position.x = journey.frameShift * 0.6;
    }
  });
  return (
    <group ref={group} position={[0, HORIZON_Y, -14]}>
      <mesh material={mat}>
        <sphereGeometry args={[50, q.mobile ? 96 : 160, q.mobile ? 64 : 120]} />
      </mesh>
      <mesh material={atmo} scale={1.025}>
        <sphereGeometry args={[50, 64, 48]} />
      </mesh>
    </group>
  );
}

/**
 * Calls onReady once the scene has drawn a few real frames (shaders compiled,
 * textures uploaded), so the page can cross-fade from its poster without a
 * black or half-built frame in between.
 */
function ReadySignal({ onReady }: { onReady?: () => void }) {
  const frames = useRef(0);
  const done = useRef(false);
  useFrame(() => {
    if (done.current) return;
    frames.current += 1;
    if (frames.current >= 3) {
      done.current = true;
      onReady?.();
    }
  });
  return null;
}

export interface CosmosSceneProps {
  mobile: boolean;
  /** Fired once, after the first few frames have been drawn. */
  onReady?: () => void;
  /** Planet labels in the visitor's language, in WORLDS order. */
  labels?: string[];
}

/** Few cores or little memory: drop crater passes, octaves and geometry. */
function isLowEnd(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = nav.hardwareConcurrency ?? 8;
  const mem = nav.deviceMemory ?? 8;
  return cores <= 4 || mem <= 3;
}

export default function CosmosScene({ mobile, labels, onReady }: CosmosSceneProps) {
  const lowEnd = useMemo(isLowEnd, []);
  const [dpr, setDpr] = useState(lowEnd ? 1 : mobile ? 1.25 : 1.5);
  const [running, setRunning] = useState(true);
  const q: Quality = useMemo(() => {
    if (lowEnd) return { mobile, lowEnd: true, octaves: 3, ringParticles: mobile ? 1600 : 3500, stars: 1500, segments: 40, dust: mobile ? 260 : 500, twinkles: 10, debris: mobile ? 6 : 10 };
    return mobile
      ? { mobile: true, lowEnd: false, octaves: 4, ringParticles: 2600, stars: 2200, segments: 56, dust: 380, twinkles: 10, debris: 9 }
      : { mobile: false, lowEnd: false, octaves: 5, ringParticles: 7000, stars: 4200, segments: 96, dust: 900, twinkles: 18, debris: 18 };
  }, [mobile, lowEnd]);

  return (
    <Canvas
      dpr={[1, dpr]}
      frameloop={running ? 'always' : 'never'}
      camera={{ position: [0, 2.4, 17], fov: mobile ? 50 : 42, near: 0.05, far: 400 }}
      gl={{ antialias: mobile, alpha: false, powerPreference: 'high-performance', stencil: false }}
      style={{ touchAction: 'pan-y' }}
      onPointerMissed={() => focusStore.clear()}
      aria-hidden="true"
    >
      <color attach="background" args={['#010208']} />
      <PerformanceMonitor onDecline={() => setDpr(1)} />
      <FrameGate onChange={setRunning} />
      <Nebula q={q} />
      <Stars radius={110} depth={40} count={q.stars} factor={3.2} saturation={0.15} fade speed={0.25} />
      <TwinkleStars count={q.twinkles} />
      <ShootingStar />
      <hemisphereLight args={['#8fa8ff', '#1a0d05', 0.35]} />
      <Suspense fallback={null}>
        <CoreScale>
          <Core q={q} />
          <RingSystem q={q} />
          <FilmReel formIn={() => formIn(ageNow())} />
        </CoreScale>
        <OrbitTrail q={q} />
        {WORLDS.map((w, i) => (
          <WorldPlanet key={w.key} index={i} q={q} label={labels?.[i] ?? w.label} />
        ))}
        <Horizon q={q} />
        <FormationHaze mobile={q.mobile} />
        <DispersalDust count={q.dust} />
        <Debris count={q.debris} />
        <ReadySignal onReady={onReady} />
      </Suspense>
      <CameraRig />
      {!lowEnd && <PostFX lite={mobile} />}
    </Canvas>
  );
}
