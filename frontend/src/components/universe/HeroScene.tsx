import React, { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Suspense, useCallback } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Stars } from '@react-three/drei';
import * as THREE from 'three';
import NebulaSky from './NebulaSky';
import ParticleField from './ParticleField';
import Planet from './Planet';
import SaturnRing from './SaturnRing';
import LogoReveal from './LogoReveal';
import WorldOrbs, { ORBIT_RADIUS } from './WorldOrbs';
import Shockwave from './Shockwave';
import PostEffects from './PostEffects';
import { getIntroState } from './introTimeline';
import { introTime, useUniverseStore } from './universeStore';

const WORLD_COUNT = 6;

/** WorldOrbs nesting: local orbit spin -> tilt -> system scroll spin -> system translation. */
export function getWorldPosition(index: number, elapsed: number, scroll: number): THREE.Vector3 {
  const angle = (index / WORLD_COUNT) * Math.PI * 2;
  const position = new THREE.Vector3(
    Math.cos(angle) * ORBIT_RADIUS,
    Math.sin(elapsed * 0.6 + index * 1.7) * 0.1,
    Math.sin(angle) * ORBIT_RADIUS,
  );
  position.applyAxisAngle(new THREE.Vector3(0, 1, 0), elapsed * 0.045);
  position.applyEuler(new THREE.Euler(1.08, 0, 0.16, 'XYZ'));
  position.applyAxisAngle(new THREE.Vector3(0, 1, 0), scroll * 0.85);
  position.y += 0.95 + scroll * 2.7;
  return position;
}

function CameraRig() {
  const pointer = useRef({ x: 0, y: 0 });
  const target = useRef(new THREE.Vector3(0, 0.62, 15.5));
  const lookTarget = useRef(new THREE.Vector3(0, 0.48, 0));
  const worldPosition = useRef(new THREE.Vector3());
  const originTarget = useRef(new THREE.Vector3());
  const diveOffset = useRef(new THREE.Vector3());
  const tilt = useRef(new THREE.Euler(1.08, 0, 0.16, 'XYZ'));

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      pointer.current.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = -((event.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  useFrame((state) => {
    const intro = getIntroState(introTime());
    const store = useUniverseStore.getState();
    if (intro.done && !store.introDone) store.finishIntro();
    const aspect = state.size.width / Math.max(1, state.size.height);
    const elapsed = state.clock.elapsedTime;
    const shakeX = Math.sin(elapsed * 85) * 0.07 * intro.flash;
    const shakeY = Math.cos(elapsed * 97) * 0.055 * intro.flash;

    if (store.enteredWorld !== null) {
      // Copy the computed point into the reusable target vector (do not discard toArray()).
      worldPosition.current.copy(getWorldPosition(store.enteredWorld, elapsed, store.scrollProgress));
      lookTarget.current.lerp(worldPosition.current, 0.055);
      diveOffset.current.set(0, 0.35, aspect < 1 ? 5.2 : 4.1);
      target.current.copy(lookTarget.current).add(diveOffset.current);
    } else {
      originTarget.current.set(0, 0.48 + store.scrollProgress * 1.1, 0);
      lookTarget.current.lerp(originTarget.current, 0.055);
      let z = intro.cameraZ + store.scrollProgress * 3.4;
      if (aspect < 1) z *= Math.pow(1 / Math.max(aspect, 0.4), 0.55);
      target.current.set(
        pointer.current.x * 0.55 + shakeX,
        0.62 + pointer.current.y * 0.32 + shakeY - store.scrollProgress * 0.45,
        z,
      );
    }

    state.camera.position.lerp(target.current, store.enteredWorld === null ? 0.05 : 0.045);
    state.camera.lookAt(lookTarget.current);
  });
  return null;
}

function UniverseGroup({ children }: { children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!ref.current) return;
    const store = useUniverseStore.getState();
    ref.current.position.y = 0.95 + store.scrollProgress * 2.7;
    ref.current.rotation.y = store.scrollProgress * 0.85;
    ref.current.scale.setScalar(store.enteredWorld !== null ? 1 : 1 - store.scrollProgress * 0.16);
  });
  return <group ref={ref}>{children}</group>;
}

interface HeroSceneProps { onSelectWorld: (index: number) => void }

export default function HeroScene({ onSelectWorld }: HeroSceneProps) {
  const [frameloop, setFrameloop] = useState<'always' | 'never'>('always');
  const quality = useMemo(() => {
    const coarse = typeof window !== 'undefined' && (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 760);
    return coarse
      ? { particles: 1200, dpr: [1, 1.15] as [number, number], samples: 0, stars: 1500 }
      : { particles: 5200, dpr: [1, 1.5] as [number, number], samples: 2, stars: 3000 };
  }, []);

  const onVisibility = useCallback(() => setFrameloop(document.hidden ? 'never' : 'always'), []);
  useEffect(() => {
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [onVisibility]);

  return (
    <Canvas dpr={quality.dpr} frameloop={frameloop} camera={{ position: [0, 0.62, 15.5], fov: 48, near: 0.1, far: 260 }} gl={{ antialias: false, alpha: false, powerPreference: 'high-performance' }} style={{ touchAction: 'pan-y' }} fallback={<div className="hero-scene-fallback" role="img" aria-label="SINA AI STUDIO cinematic universe" />}>
      <color attach="background" args={['#010208']} />
      <ambientLight intensity={0.65} />
      <pointLight position={[6, 4, 6]} intensity={1.6} decay={0} color="#00e5ff" />
      <pointLight position={[-6, -3, 2]} intensity={1.1} decay={0} color="#7c3aed" />
      <Suspense fallback={null}>
        <NebulaSky />
        <Stars radius={85} depth={45} count={quality.stars} factor={3.5} saturation={0.15} fade speed={0.45} />
        <UniverseGroup><ParticleField count={quality.particles} /><Planet /><SaturnRing /><LogoReveal /><WorldOrbs onSelectWorld={onSelectWorld} /><Shockwave /></UniverseGroup>
        <CameraRig />
      </Suspense>
      <PostEffects samples={quality.samples} />
    </Canvas>
  );
}
