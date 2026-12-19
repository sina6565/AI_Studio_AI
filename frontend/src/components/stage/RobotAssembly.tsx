import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as THREE from 'three';
import { assemblyPhase } from './stageMath';
import CharacterHud from './CharacterHud';

/**
 * CHARACTER world (owner, 2026-12-19): how a 3D character forms.
 * An original SINA robot assembles part by part on a turning platform and
 * goes wireframe → mesh → textured, then lifts apart and starts again.
 * Plain three.js in its own lazy chunk; renders only while on screen, one
 * still (textured) frame for reduced motion, and cleans up on unmount.
 */

type Part = { mesh: THREE.Mesh; home: THREE.Vector3; from: THREE.Vector3; delay: number; color: number; emissive?: number };

function panelTexture(base: string, line: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = line;
  g.lineWidth = 2;
  g.strokeRect(8, 8, 112, 112);
  g.beginPath(); g.moveTo(8, 64); g.lineTo(120, 64); g.moveTo(64, 8); g.lineTo(64, 40); g.stroke();
  for (const [x, y] of [[16, 16], [112, 16], [16, 112], [112, 112]]) {
    g.fillStyle = line;
    g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function RobotAssembly() {
  const { t } = useTranslation();
  const hostRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<0 | 1 | 2>(2);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      setFailed(true);
      return undefined;
    }
    const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 2.2, 6.4);
    camera.lookAt(0, 1.3, 0);
    scene.add(new THREE.HemisphereLight(0xbfdcff, 0x221133, 0.9));
    const key = new THREE.DirectionalLight(0xffe2b0, 1.6);
    key.position.set(3, 5, 4);
    scene.add(key);
    const rim = new THREE.PointLight(0xff5fc1, 18, 12);
    rim.position.set(-2.5, 2.5, -2);
    scene.add(rim);

    // turning platform
    const platform = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.85, 0.14, 64), new THREE.MeshStandardMaterial({ color: 0x141a33, metalness: 0.7, roughness: 0.35 }));
    platform.add(disc);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.78, 0.025, 8, 96), new THREE.MeshBasicMaterial({ color: 0x9ff3ff }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.075;
    platform.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.012, 6, 96), new THREE.MeshBasicMaterial({ color: 0xff5fc1 }));
    ring2.rotation.x = Math.PI / 2;
    ring2.position.y = 0.08;
    platform.add(ring2);
    scene.add(platform);

    // the robot, from simple parts (original design)
    const robot = new THREE.Group();
    robot.position.y = 0.08;
    robot.scale.setScalar(1.12);
    platform.add(robot);
    const shell = panelTexture('#e9eef8', '#8aa0c8');
    const dark = panelTexture('#2a3150', '#5a6aa0');
    const parts: Part[] = [];
    const add = (geo: THREE.BufferGeometry, x: number, y: number, z: number, color: number, delay: number, emissive?: number) => {
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x9ff3ff, wireframe: true }));
      mesh.position.set(x, y, z);
      robot.add(mesh);
      const dir = new THREE.Vector3(x, y - 1.2, z).normalize().multiplyScalar(2.6).add(new THREE.Vector3(0, 1.4, 0));
      parts.push({ mesh, home: new THREE.Vector3(x, y, z), from: new THREE.Vector3(x + dir.x, y + dir.y + 1.2, z + dir.z), delay, color, emissive });
    };
    add(new THREE.BoxGeometry(0.36, 0.7, 0.36, 2, 3, 2), -0.32, 0.38, 0, 0x2a3150, 0.0);
    add(new THREE.BoxGeometry(0.36, 0.7, 0.36, 2, 3, 2), 0.32, 0.38, 0, 0x2a3150, 0.05);
    add(new THREE.BoxGeometry(1.1, 0.95, 0.62, 3, 3, 2), 0, 1.25, 0, 0xe9eef8, 0.18);
    add(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 24), 0, 1.3, 0.33, 0xff5fc1, 0.3, 0xff5fc1);
    add(new THREE.SphereGeometry(0.16, 16, 12), -0.68, 1.6, 0, 0x2a3150, 0.34);
    add(new THREE.SphereGeometry(0.16, 16, 12), 0.68, 1.6, 0, 0x2a3150, 0.36);
    add(new THREE.CylinderGeometry(0.11, 0.09, 0.78, 12, 3), -0.72, 1.12, 0, 0xe9eef8, 0.42);
    add(new THREE.CylinderGeometry(0.11, 0.09, 0.78, 12, 3), 0.72, 1.12, 0, 0xe9eef8, 0.44);
    add(new THREE.BoxGeometry(0.72, 0.56, 0.58, 3, 2, 2), 0, 2.06, 0, 0xe9eef8, 0.56);
    add(new THREE.BoxGeometry(0.56, 0.16, 0.06, 2, 1, 1), 0, 2.08, 0.3, 0x9ff3ff, 0.66, 0x9ff3ff);
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.36, 6), 0.2, 2.5, 0, 0x8aa0c8, 0.74);
    add(new THREE.SphereGeometry(0.06, 12, 8), 0.2, 2.7, 0, 0xffd36b, 0.78, 0xffd36b);

    const materials = parts.map((p) => ({
      wire: p.mesh.material as THREE.MeshBasicMaterial,
      mesh: new THREE.MeshStandardMaterial({ color: 0x8a93a8, roughness: 0.75, metalness: 0.05, flatShading: true }),
      tex: new THREE.MeshStandardMaterial({
        color: p.color,
        map: p.emissive ? null : p.color === 0xe9eef8 ? shell : dark,
        roughness: 0.38,
        metalness: 0.45,
        emissive: p.emissive ?? 0x000000,
        emissiveIntensity: p.emissive ? 1.4 : 0,
      }),
    }));

    // scan plane that sweeps up during the wireframe phase
    const scan = new THREE.Mesh(new THREE.RingGeometry(0.2, 1.3, 48), new THREE.MeshBasicMaterial({ color: 0x9ff3ff, transparent: true, opacity: 0.25, side: THREE.DoubleSide }));
    scan.rotation.x = -Math.PI / 2;
    platform.add(scan);

    const resize = () => {
      const w = host.clientWidth || 400;
      const h = host.clientHeight || 400;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(host);

    let lastPhase = -1;
    const draw = (time: number) => {
      const a = assemblyPhase(time);
      platform.rotation.y = time * 0.35;
      parts.forEach((p, i) => {
        const k = Math.max(0, Math.min(1, (a.build - p.delay * 0.7) / 0.3));
        const e = 1 - Math.pow(1 - k, 3);
        p.mesh.position.lerpVectors(p.from, p.home, e);
        p.mesh.rotation.set((1 - e) * 2.4, (1 - e) * 3.1, 0);
        p.mesh.visible = k > 0.001;
        const m = materials[i];
        p.mesh.material = a.phase === 0 ? m.wire : a.phase === 1 ? m.mesh : m.tex;
      });
      scan.visible = a.phase === 0 && a.local > 3;
      scan.position.y = 0.1 + ((a.local - 3) / 2.5) * 2.8;
      robot.position.y = 0.08 + Math.sin(time * 1.6) * 0.03;
      ring.material.color.setHex(a.phase === 0 ? 0x9ff3ff : a.phase === 1 ? 0xc7cfe6 : 0xff9fdc);
      if (a.phase !== lastPhase) {
        lastPhase = a.phase;
        setPhase(a.phase);
      }
      renderer.render(scene, camera);
    };

    let raf = 0;
    let running = false;
    let time = 0;
    let last = 0;
    const frame = (now: number) => {
      time += last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      draw(time);
      if (running) raf = requestAnimationFrame(frame);
    };
    const start = () => {
      if (running || still) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };
    if (still) draw(10.5);
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(([e]) => { if (e.isIntersecting && !document.hidden) start(); else stop(); }, { threshold: 0.05 })
      : null;
    if (io) io.observe(host);
    else start();
    const onVis = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      stop();
      io?.disconnect();
      ro?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
      });
      materials.forEach((m) => { m.wire.dispose(); m.mesh.dispose(); m.tex.dispose(); });
      shell?.dispose();
      dark?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  const steps = ['wire', 'mesh', 'textured'] as const;
  return (
    <div className="ra" data-testid="robot-assembly">
      <CharacterHud />
      <div className="ra-gl" ref={hostRef} aria-hidden="true" />
      {failed && <div className="ra-fallback" aria-hidden="true" />}
      <ol className="ra-steps" aria-label={t('stage.character.stepsLabel')}>
        {steps.map((s, i) => (
          <li key={s} className={i === phase ? 'is-on' : i < phase ? 'is-done' : ''}>{t(`stage.character.${s}`)}</li>
        ))}
      </ol>
    </div>
  );
}

export default RobotAssembly;
