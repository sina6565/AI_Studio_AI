/* eslint-disable react/no-unknown-property -- three.js/R3F intrinsic props are not DOM attributes. */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { polylineLength, reelCurvePoints } from '../reel';
import { heroOpacity, journey, smoothstep } from '../journey';

/**
 * The SINA logo as a real 3D object: a ribbon of gold cinema film bent into the
 * brand S, curling around the energy core. Sprocket holes are cut out in the
 * shader (the core glows through them) and a light sweep runs along the strip.
 * Original geometry and shaders — no image textures.
 */

const VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uLen;
  uniform float uOpacity;
  uniform float uGlow;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    float u = vUv.x;            // along the strip, in strip widths
    float e = abs(vUv.y - 0.5) * 2.0; // 0 centre .. 1 edge
    // Sprocket holes punched through both edge bands.
    float hole = step(0.6, e) * step(e, 0.86) * step(0.22, fract(u * 2.4)) * step(fract(u * 2.4), 0.62);
    if (hole > 0.5) discard;
    vec3 N = normalize(vN);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(vV);
    vec3 L = normalize(vec3(-0.5, 0.6, 0.8));
    float ndv = abs(dot(N, V));
    float spec = pow(max(dot(reflect(-L, N), V), 0.0), 28.0);
    vec3 goldDark = vec3(0.30, 0.13, 0.01);
    vec3 goldLit = vec3(0.95, 0.62, 0.18);
    vec3 metal = mix(goldDark, goldLit, pow(ndv, 0.7)) + spec * vec3(1.0, 0.86, 0.55) * 1.1;
    // Film area in the middle: dark amber frames with thin gold separators.
    float filmArea = 1.0 - smoothstep(0.5, 0.55, e);
    float sep = 1.0 - smoothstep(0.0, 0.05, abs(fract(u * 0.8) - 0.5) - 0.44);
    vec3 film = mix(vec3(0.05, 0.025, 0.006), vec3(0.32, 0.15, 0.03), 0.35 + 0.35 * sin(u * 0.9 + uTime * 0.4));
    film = mix(film, metal, sep);
    vec3 col = mix(metal, film, filmArea);
    // Light sweep travelling along the strip.
    float head = mod(uTime * 5.0, uLen + 16.0) - 8.0;
    float sweep = exp(-pow(u - head, 2.0) * 0.06);
    col += vec3(1.0, 0.8, 0.45) * sweep * (0.5 + 0.7 * (1.0 - filmArea)) * uGlow;
    gl_FragColor = vec4(col * (0.72 + 0.22 * uGlow), uOpacity);
  }
`;

const SAMPLES = 220;
const WIDTH = 0.5;

function buildRibbon(): { geo: THREE.BufferGeometry; len: number } {
  const pts = reelCurvePoints(SAMPLES, { scale: 1.55, depth: 1.55, bulge: 0.95 });
  const len = polylineLength(pts);
  const pos = new Float32Array(SAMPLES * 2 * 3);
  const nor = new Float32Array(SAMPLES * 2 * 3);
  const uv = new Float32Array(SAMPLES * 2 * 2);
  const P = pts.map((p) => new THREE.Vector3(...p));
  const T = new THREE.Vector3();
  const W = new THREE.Vector3();
  const N = new THREE.Vector3();
  const view = new THREE.Vector3(0, 0, 1);
  let along = 0;
  for (let i = 0; i < SAMPLES; i += 1) {
    const a = P[Math.max(0, i - 1)];
    const b = P[Math.min(SAMPLES - 1, i + 1)];
    T.subVectors(b, a).normalize();
    W.crossVectors(T, view).normalize();
    // A gentle twist so the strip shows its edge as it curls.
    const twist = 0.45 * Math.sin((i / (SAMPLES - 1)) * Math.PI * 3.0);
    W.applyAxisAngle(T, twist);
    N.crossVectors(W, T).normalize();
    if (i > 0) along += P[i].distanceTo(P[i - 1]);
    for (let s = 0; s < 2; s += 1) {
      const k = i * 2 + s;
      const side = s === 0 ? -0.5 : 0.5;
      pos[k * 3] = P[i].x + W.x * WIDTH * side;
      pos[k * 3 + 1] = P[i].y + W.y * WIDTH * side;
      pos[k * 3 + 2] = P[i].z + W.z * WIDTH * side;
      nor[k * 3] = N.x;
      nor[k * 3 + 1] = N.y;
      nor[k * 3 + 2] = N.z;
      uv[k * 2] = along / WIDTH;
      uv[k * 2 + 1] = s;
    }
  }
  const index: number[] = [];
  for (let i = 0; i < SAMPLES - 1; i += 1) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  return { geo, len: len / WIDTH };
}

export interface FilmReelProps {
  /** 0..1 formation progress (the reel unfurls in with the core). */
  formIn: () => number;
}

export default function FilmReel({ formIn }: FilmReelProps) {
  const { geo, len } = useMemo(buildRibbon, []);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { uTime: { value: 0 }, uLen: { value: len }, uOpacity: { value: 1 }, uGlow: { value: 1 } },
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: true,
        toneMapped: false,
      }),
    [len],
  );
  const group = useRef<THREE.Group>(null);
  const title = useRef<HTMLDivElement>(null);
  useFrame((s) => {
    const t = s.clock.elapsedTime;
    const u = journey.smooth;
    const f = formIn();
    const fade = 1 - smoothstep(1.05, 1.5, u);
    mat.uniforms.uTime.value = t;
    mat.uniforms.uOpacity.value = fade * smoothstep(0, 0.6, f);
    mat.uniforms.uGlow.value = 0.7 + 0.3 * Math.sin(t * 0.7);
    if (group.current) {
      group.current.rotation.y = Math.sin(t * 0.25) * 0.14 + journey.pointerX * 0.08;
      group.current.rotation.x = -0.04 + journey.pointerY * 0.04;
      group.current.scale.setScalar(0.85 + 0.15 * f);
      group.current.visible = fade > 0.01;
    }
    if (title.current) {
      const o = heroOpacity(u) * smoothstep(0.3, 1, f);
      title.current.style.opacity = o.toFixed(3);
      title.current.style.visibility = o < 0.02 ? 'hidden' : 'visible';
    }
  });
  return (
    <group>
      <group ref={group} position={[0, 0.85, 0]}>
        <mesh geometry={geo} material={mat} renderOrder={6} />
      </group>
      <Html center position={[0, -1.05, 2.3]} zIndexRange={[4, 0]} pointerEvents="none">
        <div ref={title} className="cosmos-core-title" dir="ltr">
          <span>SINA</span>
          <small>AI STUDIO</small>
        </div>
      </Html>
    </group>
  );
}
