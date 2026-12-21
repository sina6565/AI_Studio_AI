import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

type Finish = 'gold' | 'clay' | 'glass' | 'wire';
const FINISHES: Finish[] = ['gold', 'clay', 'glass', 'wire'];

function material(f: Finish): THREE.Material {
  switch (f) {
    case 'clay': return new THREE.MeshStandardMaterial({ color: 0xc98f6b, roughness: 0.92, metalness: 0 });
    case 'glass': return new THREE.MeshPhysicalMaterial({ color: 0x9fe8ff, roughness: 0.05, metalness: 0, transmission: 0.92, thickness: 0.6, ior: 1.45, transparent: true, opacity: 0.95 });
    case 'wire': return new THREE.MeshBasicMaterial({ color: 0x7fe0ff, wireframe: true });
    default: return new THREE.MeshStandardMaterial({ color: 0xf1c45a, roughness: 0.22, metalness: 1 });
  }
}

/** A lantern built from lathe, torus and sphere geometry: SINA's own procedural prop. */
function buildLantern(): THREE.Group {
  const g = new THREE.Group();
  const profile = [[0, -1.2], [0.55, -1.2], [0.62, -1.05], [0.45, -0.9], [0.7, -0.2], [0.74, 0.35], [0.5, 0.8], [0.2, 1.0], [0.24, 1.15], [0, 1.25]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 48));
  body.name = 'skin';
  g.add(body);
  [-0.55, 0.05, 0.55].forEach((y, i) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.78 - i * 0.06, 0.035, 12, 64));
    ring.rotation.x = Math.PI / 2; ring.position.y = y; ring.name = 'skin';
    g.add(ring);
  });
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 1), new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffa53d, emissiveIntensity: 2.2 }));
  core.position.y = 0.05; core.name = 'core';
  g.add(core);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.03, 10, 32));
  hook.position.y = 1.42; hook.name = 'skin';
  g.add(hook);
  return g;
}

/** 3D world demo: a real-time turntable with drag-to-rotate and four finishes. */
const ModelTurntable: React.FC = () => {
  const { t } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const [finish, setFinish] = useState<Finish>('gold');
  const apply = useRef<(f: Finish) => void>(() => undefined);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return undefined;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch { return undefined; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    camera.position.set(0, 0.6, 6.2);
    camera.lookAt(0, 0, 0);
    scene.add(new THREE.HemisphereLight(0xbfe8ff, 0x1a0b22, 0.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(3, 4, 5); scene.add(key);
    const rim = new THREE.DirectionalLight(0x3fb8ff, 2.5); rim.position.set(-4, 2, -3); scene.add(rim);
    const model = buildLantern();
    scene.add(model);
    apply.current = (f) => {
      model.traverse((o) => {
        if (o instanceof THREE.Mesh && o.name === 'skin') {
          (o.material as THREE.Material | undefined)?.dispose?.();
          o.material = material(f);
        }
      });
    };
    apply.current('gold');
    const resize = () => {
      const w = el.clientWidth; const h = el.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : undefined;
    ro?.observe(el);
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let vy = reduced ? 0 : 0.5; let rx = -0.12; let dragging: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => { dragging = { x: e.clientX, y: e.clientY }; el.setPointerCapture?.(e.pointerId); };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - dragging.x; const dy = e.clientY - dragging.y;
      model.rotation.y += dx * 0.01; rx = Math.max(-0.6, Math.min(0.6, rx + dy * 0.005));
      vy = dx * 0.6; dragging = { x: e.clientX, y: e.clientY };
    };
    const up = () => { dragging = null; };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    let raf = 0; let last = performance.now(); let visible = true;
    const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { last = performance.now(); raf = requestAnimationFrame(loop); } }) : undefined;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!dragging) { model.rotation.y += vy * dt; vy += ((reduced ? 0 : 0.5) - vy) * Math.min(1, dt * 1.5); }
      model.rotation.x += (rx - model.rotation.x) * 0.1;
      const core = model.getObjectByName('core');
      if (core) core.scale.setScalar(1 + Math.sin(now / 400) * 0.06);
      renderer.render(scene, camera);
      if (visible) raf = requestAnimationFrame(loop);
    };
    io?.observe(el);
    raf = requestAnimationFrame(loop);
    setReady(true);
    return () => {
      cancelAnimationFrame(raf); io?.disconnect(); ro?.disconnect();
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      model.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
      pmrem.dispose(); renderer.dispose(); renderer.domElement.remove();
    };
  }, []);

  useEffect(() => { apply.current(finish); }, [finish]);

  return (
    <div className="cd cd-3d" data-testid="demo-3d">
      <div className="cd-head"><h3>{t('cosmos.demo.threeD.title')}</h3><p>{t('cosmos.demo.threeD.hint')}</p></div>
      <div ref={host} className="cd-3d-stage" role="img" aria-label={t('cosmos.demo.threeD.label')}>
        <span className="cd-3d-floor" aria-hidden="true" />
        {!ready && <span className="cd-3d-loading">{t('cosmos.demo.threeD.loading')}</span>}
      </div>
      <div className="cd-chips cd-center" role="radiogroup" aria-label={t('cosmos.demo.threeD.title')}>
        {FINISHES.map((f) => (
          <button key={f} type="button" role="radio" aria-checked={finish === f} className={`cd-chip ${finish === f ? 'is-on' : ''}`} onClick={() => setFinish(f)}>
            {t(`cosmos.demo.threeD.finishes.${f}`)}
          </button>
        ))}
      </div>
    </div>
  );
};

export default ModelTurntable;
