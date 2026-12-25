/**
 * Gameplay-room design gates (roomDesign.ts) — automated port of the
 * build-3d-game-rooms doctrine (tabutyn, MIT) for SINA's arena3d rooms.
 */
import { heuristicPlan } from '../src/game/godot/gamePlan';
import {
  GAMEPLAY_ROOM_RULES, ROOM_CHECKS, arenaShell, designArenaRoom, occludedPickups, planGap, radialDecor,
  reachablePickups, segmentHitsBox, validateArenaRoom, type RoomBox, type Vec3,
} from '../src/game/godot/roomDesign';

const PROMPTS = [
  'A neon cyber city where I collect 12 data chips before time runs out',
  'a lava world, hard mode, 20 embers',
  'یک بازی فضایی بساز که ۱۵ ستاره جمع کنم',
  'make a 3D game in a forest with 30 mushrooms, hard',
];

describe('room design gates (gameplay-room)', () => {
  it('every generated arena passes the Function and Form gates across many seeds', () => {
    for (const prompt of PROMPTS) {
      const plan = heuristicPlan(prompt);
      for (let s = 0; s < 8; s += 1) {
        const room = designArenaRoom(plan, `job-${s}`);
        expect({ prompt, s, gates: room.report.gates, failures: room.report.failures }).toEqual({ prompt, s, failures: [], gates: { function: true, form: true } });
        expect(room.report.gates).toEqual({ function: true, form: true });
        for (const c of ROOM_CHECKS) expect(room.report.checks[c]).toBe(true);
        expect(room.items).toHaveLength(plan.collectibleCount);
        expect(room.report.metrics.reachable).toBe(plan.collectibleCount);
        expect(room.report.strangestElement.length).toBeGreaterThan(5);
      }
    }
  });

  it('is deterministic for a seed and keeps the E1 pickup positions', () => {
    const plan = heuristicPlan('a lava world, hard mode, 20 embers');
    expect(designArenaRoom(plan, 'job-x')).toEqual(designArenaRoom(plan, 'job-x'));
    expect(designArenaRoom(plan, 'job-x').items).toEqual(designArenaRoom({ ...plan, obstacleCount: 0 }, 'job-x').items);
  });

  it('seals the shell: walls are thick and overlap at every corner', () => {
    const shell = arenaShell(28);
    const ns = shell.filter((w) => w.name === 'WallNorth' || w.name === 'WallSouth');
    const we = shell.filter((w) => w.name === 'WallWest' || w.name === 'WallEast');
    for (const w of ns) expect(w.size[0]).toBe(29);
    for (const w of we) expect(w.size[2]).toBe(29);
    // corner overlap: north wall and west wall share volume (gap 0)
    expect(planGap(ns[0], we[0])).toBe(0);
  });

  it('rejects a pickup walled off by obstacles (reachability)', () => {
    const item: Vec3 = [8, 1.2, 8];
    const ring: RoomBox[] = [
      { pos: [8, 1, 5.5], size: [6, 2, 1] }, { pos: [8, 1, 10.5], size: [6, 2, 1] },
      { pos: [5.5, 1, 8], size: [1, 2, 6] }, { pos: [10.5, 1, 8], size: [1, 2, 6] },
    ];
    expect(reachablePickups(28, [item], ring)).toEqual([false]);
    expect(reachablePickups(28, [item], ring.slice(0, 3))).toEqual([true]);
    const report = validateArenaRoom(28, [item], ring, radialDecor(28, 's'));
    expect(report.checks.reachability).toBe(false);
    expect(report.gates.function).toBe(false);
  });

  it('rejects snag gaps narrower than the clear width, allows sealed or wide gaps', () => {
    const a: RoomBox = { pos: [6, 1, 0], size: [2, 2, 2] };
    const snag: RoomBox = { pos: [8.8, 1, 0], size: [2, 2, 2] }; // 0.8 m gap: the 0.8 m player jams
    const sealed: RoomBox = { pos: [8, 1, 0], size: [2, 2, 2] }; // touching
    const wide: RoomBox = { pos: [10, 1, 0], size: [2, 2, 2] }; // 2 m passage
    const decor = radialDecor(28, 's');
    expect(validateArenaRoom(28, [], [a, snag], decor).checks.clearWidth).toBe(false);
    expect(validateArenaRoom(28, [], [a, sealed], decor).checks.clearWidth).toBe(true);
    expect(validateArenaRoom(28, [], [a, wide], decor).checks.clearWidth).toBe(true);
  });

  it('rejects a pickup hidden from the follow camera by a tall obstacle', () => {
    const item: Vec3 = [6, 1.2, -6];
    const wall: RoomBox = { pos: [6, 1.5, -4.2], size: [2, 3, 1] }; // just south of the pickup, between it and the camera
    expect(segmentHitsBox([6, 9.2, 4], item, wall)).toBe(true);
    expect(occludedPickups([item], [wall], GAMEPLAY_ROOM_RULES)).toEqual([0]);
    expect(validateArenaRoom(28, [item], [wall], radialDecor(28, 's')).checks.cameraReadability).toBe(false);
  });

  it('keeps the spawn envelope clear and props on the floor', () => {
    const decor = radialDecor(28, 's');
    expect(validateArenaRoom(28, [], [{ pos: [2, 1, 0], size: [1, 2, 1] }], decor).checks.spawnReserve).toBe(false);
    expect(validateArenaRoom(28, [], [{ pos: [8, 1.5, 0], size: [1, 2, 1] }], decor).checks.support).toBe(false); // floats 0.5 m
    expect(validateArenaRoom(28, [], [{ pos: [8, 1, 0], size: [1, 2, 1] }], decor).checks.support).toBe(true);
  });

  it('composes the decor ring as two radial families offset by one sector, facing the room', () => {
    const { slots, order } = radialDecor(36, 'seed');
    expect(slots).toHaveLength(order * 2);
    slots.forEach((s, i) => expect(s.family).toBe(i % 2));
    const angles = slots.map((s) => Math.atan2(s.pos[2], s.pos[0]));
    const step = (Math.PI * 2) / slots.length;
    for (let i = 1; i < angles.length; i += 1) {
      const d = ((angles[i] - angles[i - 1]) + Math.PI * 4) % (Math.PI * 2);
      expect(d).toBeCloseTo(step, 1);
    }
    for (const s of slots) {
      expect(Math.hypot(s.pos[0], s.pos[2])).toBeGreaterThan(36 / 2 + 3);
      expect(s.pos[1]).toBe(0);
      // yaw makes local -Z point back at the origin
      const yaw = (s.yawDegrees * Math.PI) / 180;
      const fwd = [-Math.sin(yaw), -Math.cos(yaw)];
      const toCentre = [-s.pos[0], -s.pos[2]];
      const len = Math.hypot(toCentre[0], toCentre[1]);
      expect((fwd[0] * toCentre[0] + fwd[1] * toCentre[1]) / len).toBeGreaterThan(0.95);
    }
  });
});
