/* eslint-disable react/no-unknown-property -- three.js/R3F intrinsic props (args, material, …) are not DOM attributes. */
/**
 * Space life around the SINA core, all kept very slow and subtle:
 *  - FormationHaze: the bright glow that hugs the core while it forms, then
 *    calms and spreads outward into the whole scene as a soft nebula haze.
 *  - DispersalDust: glowing motes that leave the core after it forms and
 *    settle across the scene as faint space dust.
 *  - TwinkleStars: a few far stars that rarely flash.
 *  - ShootingStar: an occasional meteor crossing the background.
 *  - Debris: slowly drifting rock fragments; the near ones give parallax.
 * Everything reads the shared `journey` state, so it pauses with the scene.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { NOISE } from './shaders';
import { FORM_SETTLED_AGE, formationAge, formationGlow, hazeSpread, journey, smoothstep } from '../journey';

/** Seconds since the core started forming, read from the shared journey state. */
export const ageNow = (): number =>
  journey.formSettled ? FORM_SETTLED_AGE : formationAge(performance.now() / 1000, journey.formStart);

/** Deterministic PRNG so every visit gets the same composition. */
function rng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/* ------------------------------------------------------------------ */
/* Formation glow → nebula haze                                         */
/* ------------------------------------------------------------------ */
const HAZE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const HAZE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uGlow;
  uniform float uSpread;
  uniform float uFade;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    vec2 c = (vUv - 0.5) * 64.0;
    float r = length(c);
    float n = fbm(vec3(c * 0.085, uTime * 0.012));
    float n2 = fbm(vec3(c * 0.2 + 4.0, uTime * 0.018));
    // Tight glow hugging the core; it is strongest while the core forms.
    float halo = exp(-pow(max(r - 1.7, 0.0) / (1.2 + 1.6 * uGlow), 1.35));
    // Haze front travelling outward as the glow disperses.
    float R = mix(2.8, 27.0, uSpread);
    float front = exp(-pow(r / R, 2.0));
    float wisps = smoothstep(0.22, 0.8, n) * (0.55 + 0.7 * n2);
    vec3 gold = vec3(1.0, 0.6, 0.22);
    vec3 cool = mix(vec3(0.2, 0.38, 1.0), vec3(0.6, 0.26, 0.95), n2);
    vec3 col = gold * halo * uGlow * 0.75;
    float hz = front * wisps * mix(0.85, 0.34, uSpread) * smoothstep(0.0, 0.12, uSpread);
    col += mix(gold, cool, smoothstep(2.5, 15.0, r)) * hz * 0.6;
    col *= uFade * (1.0 - smoothstep(25.0, 32.0, r));
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function FormationHaze({ mobile }: { mobile: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: HAZE_VERT,
        fragmentShader: HAZE_FRAG,
        uniforms: { uTime: { value: 0 }, uGlow: { value: 0 }, uSpread: { value: 0 }, uFade: { value: 1 } },
        defines: { OCTAVES: mobile ? 3 : 4 },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [mobile],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((s) => {
    const age = ageNow();
    mat.uniforms.uTime.value = s.clock.elapsedTime;
    mat.uniforms.uGlow.value = formationGlow(age);
    mat.uniforms.uSpread.value = hazeSpread(age);
    // Thin out while the camera dives through the core.
    mat.uniforms.uFade.value = 1 - 0.85 * smoothstep(0.9, 1.7, journey.smooth);
    ref.current?.quaternion.copy(s.camera.quaternion);
  });
  return (
    <mesh ref={ref} material={mat} renderOrder={-2}>
      <planeGeometry args={[64, 64]} />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/* Dust that disperses outward from the core                            */
/* ------------------------------------------------------------------ */
const DUST_VERT = /* glsl */ `
  attribute vec3 aDir;
  attribute float aDist;
  attribute float aDelay;
  attribute float aDur;
  attribute float aSize;
  attribute float aHue;
  attribute float aPhase;
  uniform float uAge;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uFade;
  uniform float uStart;
  varying float vA;
  varying vec3 vC;
  void main() {
    float k = clamp((uAge - uStart - aDelay) / aDur, 0.0, 1.0);
    float e = 1.0 - pow(1.0 - k, 3.0);
    float r = mix(2.1, aDist, e);
    float ang = aPhase + uTime * 0.03 / (1.0 + r * 0.35);
    float c = cos(ang);
    float s = sin(ang);
    vec3 p = vec3(aDir.x * c - aDir.z * s, aDir.y, aDir.x * s + aDir.z * c) * r;
    p.y += sin(uTime * 0.07 + aPhase * 3.0) * 0.18;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uPixelRatio * (32.0 / max(1.0, -mv.z)) * mix(1.7, 1.0, e);
    float tw = 0.75 + 0.25 * sin(uTime * 0.6 + aPhase * 7.0);
    vA = smoothstep(0.0, 0.06, k) * mix(1.0, 0.34, e) * tw * uFade;
    vC = mix(vec3(1.0, 0.74, 0.38), mix(vec3(0.5, 0.64, 1.0), vec3(0.82, 0.52, 1.0), aHue), e * 0.85);
  }
`;
const DUST_FRAG = /* glsl */ `
  varying float vA;
  varying vec3 vC;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(vC * a * a * vA, 1.0);
  }
`;

export function DispersalDust({ count }: { count: number }) {
  const { gl } = useThree();
  const data = useMemo(() => {
    const r = rng(42);
    const dir = new Float32Array(count * 3);
    const dist = new Float32Array(count);
    const delay = new Float32Array(count);
    const dur = new Float32Array(count);
    const size = new Float32Array(count);
    const hue = new Float32Array(count);
    const phase = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      const th = r() * Math.PI * 2;
      const y = (r() * 2 - 1) * 0.55;
      const v = new THREE.Vector3(Math.cos(th), y, Math.sin(th)).normalize();
      dir.set([v.x, v.y, v.z], i * 3);
      dist[i] = 3.4 + Math.pow(r(), 0.75) * 22;
      delay[i] = r() * 3.6;
      dur[i] = 4.5 + r() * 5.5;
      size[i] = 0.8 + Math.pow(r(), 2.5) * 2.6;
      hue[i] = r();
      phase[i] = r() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
    geo.setAttribute('aDist', new THREE.BufferAttribute(dist, 1));
    geo.setAttribute('aDelay', new THREE.BufferAttribute(delay, 1));
    geo.setAttribute('aDur', new THREE.BufferAttribute(dur, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aHue', new THREE.BufferAttribute(hue, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 30);
    const mat = new THREE.ShaderMaterial({
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      uniforms: {
        uAge: { value: 0 },
        uTime: { value: 0 },
        uPixelRatio: { value: gl.getPixelRatio() },
        uFade: { value: 1 },
        uStart: { value: 2.6 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geo, mat };
  }, [count, gl]);
  useEffect(
    () => () => {
      data.geo.dispose();
      data.mat.dispose();
    },
    [data],
  );
  useFrame((s) => {
    data.mat.uniforms.uAge.value = ageNow();
    data.mat.uniforms.uTime.value = s.clock.elapsedTime;
    data.mat.uniforms.uFade.value = 1 - 0.6 * smoothstep(1.2, 2.0, journey.smooth);
  });
  return <points geometry={data.geo} material={data.mat} frustumCulled={false} />;
}

/* ------------------------------------------------------------------ */
/* Rare star flashes                                                    */
/* ------------------------------------------------------------------ */
const TWINKLE_VERT = /* glsl */ `
  attribute float aRate;
  attribute float aPhase;
  attribute float aFlare;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vF;
  void main() {
    float f = pow(max(0.0, sin(uTime * aRate + aPhase)), 320.0);
    vF = f;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = (2.0 + f * aFlare) * uPixelRatio;
  }
`;
const TWINKLE_FRAG = /* glsl */ `
  varying float vF;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q);
    float core = smoothstep(0.5, 0.0, d);
    float spikes = (smoothstep(0.05, 0.0, abs(q.x)) + smoothstep(0.05, 0.0, abs(q.y))) * smoothstep(0.5, 0.05, d);
    float a = core * core * (0.22 + 0.9 * vF) + spikes * vF * 0.7;
    gl_FragColor = vec4(vec3(0.86, 0.92, 1.0) * a, 1.0);
  }
`;

export function TwinkleStars({ count }: { count: number }) {
  const { gl } = useThree();
  const data = useMemo(() => {
    const r = rng(9001);
    const pos = new Float32Array(count * 3);
    const rate = new Float32Array(count);
    const phase = new Float32Array(count);
    const flare = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      // Mostly behind and around the core as seen from the hero camera.
      const th = (r() * 1.6 - 0.8) * Math.PI + Math.PI * 1.5;
      const y = r() * 1.3 - 0.45;
      const v = new THREE.Vector3(Math.cos(th), y, Math.sin(th)).normalize().multiplyScalar(70 + r() * 25);
      pos.set([v.x, v.y, v.z], i * 3);
      rate[i] = 0.06 + r() * 0.1;
      phase[i] = r() * Math.PI * 2;
      flare[i] = 6 + r() * 8;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aRate', new THREE.BufferAttribute(rate, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    geo.setAttribute('aFlare', new THREE.BufferAttribute(flare, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: TWINKLE_VERT,
      fragmentShader: TWINKLE_FRAG,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: gl.getPixelRatio() } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geo, mat };
  }, [count, gl]);
  useEffect(
    () => () => {
      data.geo.dispose();
      data.mat.dispose();
    },
    [data],
  );
  useFrame((s) => {
    data.mat.uniforms.uTime.value = s.clock.elapsedTime;
  });
  return <points geometry={data.geo} material={data.mat} frustumCulled={false} />;
}

/* ------------------------------------------------------------------ */
/* Occasional shooting star (background only, hero section)             */
/* ------------------------------------------------------------------ */
const METEOR_VERT = HAZE_VERT;
const METEOR_FRAG = /* glsl */ `
  uniform float uAlpha;
  varying vec2 vUv;
  void main() {
    float h = vUv.x;
    float w = mix(0.06, 0.5, pow(h, 3.0));
    float a = smoothstep(w, 0.0, abs(vUv.y - 0.5)) * pow(h, 1.8);
    a += smoothstep(0.92, 1.0, h) * smoothstep(0.5, 0.0, abs(vUv.y - 0.5)) * 0.8;
    gl_FragColor = vec4(mix(vec3(0.45, 0.65, 1.0), vec3(1.0, 0.97, 0.9), h) * a * uAlpha, 1.0);
  }
`;

const METEOR_DEPTH = 62;

export function ShootingStar() {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: METEOR_VERT,
        fragmentShader: METEOR_FRAG,
        uniforms: { uAlpha: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  );
  const geo = useMemo(() => new THREE.PlaneGeometry(1, 1).translate(-0.5, 0, 0), []);
  useEffect(
    () => () => {
      mat.dispose();
      geo.dispose();
    },
    [mat, geo],
  );
  const st = useRef({ next: 7 + Math.random() * 6, start: -1, dur: 1.5, x: 0, y: 0, ang: 0, travel: 0, len: 0 });
  const tmp = useMemo(
    () => ({ right: new THREE.Vector3(), up: new THREE.Vector3(), fwd: new THREE.Vector3(), q: new THREE.Quaternion(), z: new THREE.Vector3(0, 0, 1) }),
    [],
  );
  useFrame((s) => {
    const m = ref.current;
    if (!m) return;
    const t = s.clock.elapsedTime;
    const S = st.current;
    const cam = s.camera as THREE.PerspectiveCamera;
    const hh = METEOR_DEPTH * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const hw = hh * cam.aspect;
    if (S.start < 0) {
      m.visible = false;
      if (t >= S.next && journey.smooth < 0.85 && (journey.formSettled || journey.formStart >= 0)) {
        const dirSign = Math.random() < 0.5 ? -1 : 1;
        S.start = t;
        S.dur = 1.3 + Math.random() * 0.7;
        S.x = (Math.random() * 1.2 - 0.6) * hw - dirSign * hw * 0.2;
        S.y = (0.25 + Math.random() * 0.55) * hh;
        S.ang = dirSign > 0 ? -THREE.MathUtils.degToRad(22 + Math.random() * 18) : Math.PI + THREE.MathUtils.degToRad(22 + Math.random() * 18);
        S.travel = hw * (0.45 + Math.random() * 0.3);
        S.len = hw * (0.16 + Math.random() * 0.08);
      }
      return;
    }
    const k = (t - S.start) / S.dur;
    if (k >= 1) {
      S.start = -1;
      S.next = t + 9 + Math.random() * 14;
      m.visible = false;
      return;
    }
    m.visible = true;
    const px = S.x + Math.cos(S.ang) * S.travel * k;
    const py = S.y + Math.sin(S.ang) * S.travel * k;
    cam.matrixWorld.extractBasis(tmp.right, tmp.up, tmp.fwd);
    m.position
      .copy(cam.position)
      .addScaledVector(tmp.right, px)
      .addScaledVector(tmp.up, py)
      .addScaledVector(tmp.fwd, -METEOR_DEPTH);
    m.quaternion.copy(cam.quaternion).multiply(tmp.q.setFromAxisAngle(tmp.z, S.ang));
    m.scale.set(S.len * (0.4 + 0.6 * Math.min(1, k * 3)), hh * 0.006, 1);
    mat.uniforms.uAlpha.value = Math.pow(Math.sin(Math.PI * k), 0.8) * 0.85;
  });
  return <mesh ref={ref} geometry={geo} material={mat} visible={false} renderOrder={-1} frustumCulled={false} />;
}

/* ------------------------------------------------------------------ */
/* Drifting debris                                                      */
/* ------------------------------------------------------------------ */
interface Rock {
  r: number;
  a0: number;
  w: number;
  y: number;
  bob: number;
  ph: number;
  s: number;
  spin: THREE.Vector3;
  rot: THREE.Euler;
}

export function Debris({ count }: { count: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position as THREE.BufferAttribute;
    const r = rng(77);
    const cache = new Map<string, number>();
    for (let i = 0; i < p.count; i += 1) {
      // Jitter shared vertices identically so the rock stays closed.
      const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
      let k = cache.get(key);
      if (k === undefined) {
        k = 0.72 + r() * 0.5;
        cache.set(key, k);
      }
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.82, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    return g;
  }, []);
  const mat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#4a4038', roughness: 0.92, metalness: 0.08, flatShading: true, emissive: '#140a04' }),
    [],
  );
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  const rocks = useMemo<Rock[]>(() => {
    const r = rng(1234);
    return Array.from({ length: count }, (_, i) => {
      // A third are near fragments off to the sides (parallax); the rest drift
      // behind and around the system, never across the logo.
      const near = i % 3 === 0;
      const side = i % 2 === 0 ? -1 : 1;
      return {
        r: near ? 11.5 + r() * 2.5 : 9 + r() * 8,
        a0: near ? Math.PI / 2 + side * (0.62 + r() * 0.3) : Math.PI * (1.05 + r() * 0.9),
        w: (r() < 0.5 ? -1 : 1) * (0.0006 + r() * 0.0009),
        y: near ? -1 + r() * 4.5 : -3 + r() * 6,
        bob: 0.1 + r() * 0.25,
        ph: r() * Math.PI * 2,
        s: near ? 0.07 + r() * 0.09 : 0.06 + Math.pow(r(), 2) * 0.2,
        spin: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.12),
        rot: new THREE.Euler(r() * 6, r() * 6, r() * 6),
      };
    });
  }, [count]);
  const m4 = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const p = useMemo(() => new THREE.Vector3(), []);
  const sc = useMemo(() => new THREE.Vector3(), []);
  const e = useMemo(() => new THREE.Euler(), []);
  useFrame((s) => {
    const inst = ref.current;
    if (!inst) return;
    const t = s.clock.elapsedTime;
    rocks.forEach((k, i) => {
      const a = k.a0 + t * k.w;
      p.set(Math.cos(a) * k.r, k.y + Math.sin(t * 0.05 + k.ph) * k.bob, Math.sin(a) * k.r);
      e.set(k.rot.x + t * k.spin.x, k.rot.y + t * k.spin.y, k.rot.z + t * k.spin.z);
      q.setFromEuler(e);
      sc.setScalar(k.s);
      m4.compose(p, q, sc);
      inst.setMatrixAt(i, m4);
    });
    inst.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geo, mat, count]} frustumCulled={false} />;
}
