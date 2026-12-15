import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/**
 * Small three.js GLB viewer for the demo: studio lights, gold rim, slow auto-orbit,
 * drag to orbit. Renders only while on screen and cleans up every GPU resource.
 */
const ModelViewer: React.FC<{ src: string; label: string }> = ({ src, label }) => {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const el = host.current;
    if (!el) return undefined;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      setState('error');
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x1a1020, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(3, 5, 4);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xf5c15d, 2.4);
    rim.position.set(-4, 2, -3);
    scene.add(rim);
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(1, 64),
      new THREE.MeshBasicMaterial({ color: 0xf5c15d, transparent: true, opacity: 0.08 }),
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 1.4;

    let disposed = false;
    let visible = true;
    let frame = 0;
    const resize = () => {
      const w = el.clientWidth || 300;
      const h = el.clientHeight || 260;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(el);
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; })
      : null;
    io?.observe(el);

    const loop = () => {
      if (disposed) return;
      frame = requestAnimationFrame(loop);
      if (!visible) return;
      controls.update();
      renderer.render(scene, camera);
    };

    new GLTFLoader().load(src, (gltf) => {
      if (disposed) return;
      const root = gltf.scene;
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const radius = Math.max(size.x, size.y, size.z) || 1;
      root.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
      scene.add(root);
      floor.scale.setScalar(radius * 0.8);
      controls.target.set(0, size.y / 2, 0);
      camera.position.set(radius * 1.6, size.y * 0.9 + radius * 0.5, radius * 1.9);
      camera.near = radius / 100;
      camera.far = radius * 50;
      camera.updateProjectionMatrix();
      setState('ready');
      loop();
    }, undefined, () => { if (!disposed) setState('error'); });

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      ro?.disconnect();
      io?.disconnect();
      controls.dispose();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose()); else mat?.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [src]);

  return (
    <div className={`demo-model is-${state}`} ref={host} role="img" aria-label={label}>
      {state !== 'ready' && <span className="demo-model-state" aria-hidden="true" />}
    </div>
  );
};

export default ModelViewer;
