/* eslint-disable react/no-unknown-property -- react-three-fiber JSX props */
import React, { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { Bounds, ContactShadows, OrbitControls, useGLTF } from '@react-three/drei';

function Model({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  return <primitive object={scene} />;
}

/** Orbitable preview of a GLB the 3D world produced (lazy chunk). */
const GlbViewer: React.FC<{ url: string; label: string }> = ({ url, label }) => (
  <div className="ws-glb" role="img" aria-label={label} data-testid="glb-viewer">
    <Canvas dpr={[1, 2]} camera={{ position: [2.6, 1.8, 2.6], fov: 40 }} gl={{ antialias: true, preserveDrawingBuffer: true }}>
      <color attach="background" args={['#070912']} />
      <hemisphereLight args={['#ffe7b8', '#1a1030', 0.9]} />
      <directionalLight position={[3, 5, 2]} intensity={1.6} color="#ffd9a0" />
      <directionalLight position={[-4, 2, -3]} intensity={0.6} color="#7fb8ff" />
      <Suspense fallback={null}>
        <Bounds fit clip observe margin={1.3}>
          <Model url={url} />
        </Bounds>
        <ContactShadows position={[0, -0.001, 0]} opacity={0.55} scale={8} blur={2.4} far={4} color="#000" />
      </Suspense>
      <OrbitControls makeDefault autoRotate autoRotateSpeed={0.8} enablePan={false} />
    </Canvas>
  </div>
);

export default GlbViewer;
