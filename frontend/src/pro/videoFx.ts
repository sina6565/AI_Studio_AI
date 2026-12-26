/** Spark physics for the VIDEO hero's muzzle flash and drifting embers (pure, tested). */
export interface Spark { x: number; y: number; vx: number; vy: number; life: number; max: number; hot: boolean }

export function spawnSparks(n: number, x: number, y: number, rand: () => number = Math.random): Spark[] {
  const out: Spark[] = [];
  for (let i = 0; i < n; i += 1) {
    const a = -Math.PI / 2 + (rand() - 0.5) * 1.9;
    const v = 1.6 + rand() * 4.2;
    out.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 26 + rand() * 30, hot: rand() > 0.35 });
  }
  return out;
}
