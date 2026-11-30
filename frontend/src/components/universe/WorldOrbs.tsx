import { useMemo, useRef } from 'react';
import { ThreeEvent, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { WORLD_COLORS, getIntroState, orbReveal } from './introTimeline';
import { introTime, useUniverseStore } from './universeStore';
import { getGlowTexture } from './glowTexture';

export const ORBIT_RADIUS = 3.45;
interface WorldOrbsProps { onSelectWorld: (index: number) => void }

/** The clickable planets are the portals; capability navigation remains in the in-world UI. */
export default function WorldOrbs({ onSelectWorld }: WorldOrbsProps) {
  const groupRef = useRef<THREE.Group>(null);
  const orbsRef = useRef<(THREE.Group | null)[]>([]);
  const ringsRef = useRef<(THREE.Mesh | null)[]>([]);
  const glowTexture = useMemo(() => getGlowTexture(), []);
  const setActiveWorld = useUniverseStore((state) => state.setActiveWorld);

  useFrame((state) => {
    const intro = getIntroState(introTime());
    const { activeWorld, enteredWorld } = useUniverseStore.getState();
    const elapsed = state.clock.elapsedTime;
    if (groupRef.current) groupRef.current.rotation.y = elapsed * 0.045;

    orbsRef.current.forEach((orb, index) => {
      if (!orb) return;
      const reveal = orbReveal(intro.worldsReveal, index, WORLD_COLORS.length);
      const angle = (index / WORLD_COLORS.length) * Math.PI * 2;
      const position = new THREE.Vector3(Math.cos(angle) * ORBIT_RADIUS, Math.sin(elapsed * 0.6 + index * 1.7) * 0.1, Math.sin(angle) * ORBIT_RADIUS);
      orb.position.lerpVectors(new THREE.Vector3(0, 0, 0), position, reveal);
      const focused = enteredWorld === index;
      const hovered = activeWorld === index;
      const pulse = 1 + Math.sin(elapsed * 1.8 + index * 2.1) * 0.045;
      const focusScale = enteredWorld !== null ? (focused ? 1.7 : 0.35) : hovered ? 1.24 : 1;
      orb.scale.setScalar(Math.max(0.0001, reveal * focusScale * pulse));
      orb.visible = reveal > 0.002;
    });

    ringsRef.current.forEach((ring, index) => {
      if (!ring) return;
      const material = ring.material as THREE.MeshBasicMaterial;
      material.opacity = (index === 0 ? 0.5 : 0.32) * intro.worldsReveal;
      ring.rotation.z = elapsed * (index === 0 ? 0.05 : -0.035);
    });
  });

  const onOver = (index: number) => (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    setActiveWorld(index);
    if (typeof document !== 'undefined') document.body.style.cursor = 'pointer';
  };
  const onOut = () => {
    setActiveWorld(-1);
    if (typeof document !== 'undefined') document.body.style.cursor = '';
  };
  const onClick = (index: number) => (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onSelectWorld(index);
  };

  return (
    <group rotation={[1.08, 0, 0.16]}>
      <group ref={groupRef}>
        {WORLD_COLORS.map((color, index) => (
          <group key={color} ref={(element) => { orbsRef.current[index] = element; }} onPointerOver={onOver(index)} onPointerOut={onOut} onClick={onClick(index)}>
            <mesh>
              <sphereGeometry args={[0.19, 40, 32]} />
              <meshStandardMaterial color="#0a1128" emissive={color} emissiveIntensity={2.2} metalness={0.48} roughness={0.23} />
            </mesh>
            <sprite scale={[1.05, 1.05, 1]}>
              <spriteMaterial map={glowTexture} color={color} transparent opacity={0.72} depthWrite={false} blending={THREE.AdditiveBlending} />
            </sprite>
            <pointLight color={color} intensity={1.8} distance={4.5} decay={1.4} />
          </group>
        ))}
      </group>
      <mesh ref={(element) => { ringsRef.current[0] = element; }} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[ORBIT_RADIUS, 0.012, 8, 220]} /><meshBasicMaterial color="#22d3ee" transparent opacity={0} toneMapped={false} />
      </mesh>
      <mesh ref={(element) => { ringsRef.current[1] = element; }} rotation={[Math.PI / 2 + 0.22, 0.3, 0]}>
        <torusGeometry args={[ORBIT_RADIUS * 1.14, 0.009, 8, 220]} /><meshBasicMaterial color="#8b5cf6" transparent opacity={0} toneMapped={false} />
      </mesh>
    </group>
  );
}
