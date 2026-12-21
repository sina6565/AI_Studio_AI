// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import '../i18n/config';
import {
  ORBIT3D, activeTourWorld, flyEase, labelVisibility, nearness, planetPose, planetPosition, sectionProgress, tourSegment,
} from './orbit3d';
import { flagshipMode, type CapabilityInput } from './capability';
import { promptRoute } from './PromptBox';
import { OPEN_GUEST_GATE_EVENT } from '../explore/guest';

afterEach(() => {
  cleanup();
  vi.resetModules();
  vi.doUnmock('../launch/campaign');
});

describe('orbit3d maths', () => {
  it('puts six worlds on the ring, mirrored for RTL, at even spacing', () => {
    const ps = Array.from({ length: 6 }, (_, i) => planetPosition(i, 6, 0));
    for (const p of ps) expect(Math.hypot(p[0], p[2])).toBeCloseTo(ORBIT3D.radius, 5);
    const rtl = planetPosition(0, 6, 0, true);
    expect(rtl[0]).toBeCloseTo(-ps[0][0], 5);
    expect(rtl[2]).toBeCloseTo(ps[0][2], 5);
    // The near half of the ring dips below the core (the ring reads as tilted from above).
    const front = ps.reduce((a, b) => (b[2] > a[2] ? b : a));
    expect(front[1]).toBeLessThan(0);
    expect(nearness(front)).toBeGreaterThan(0.5);
  });

  it('keeps every world named except while the core covers it', () => {
    expect(labelVisibility([0, 1, -ORBIT3D.radius])).toBe(0);
    expect(labelVisibility([ORBIT3D.radius, 0, 0])).toBeGreaterThan(0.6);
    expect(labelVisibility([0, -1, ORBIT3D.radius])).toBeCloseTo(1, 5);
  });

  it('frames a planet off-centre for its caption and steps the tour with holds', () => {
    const p = planetPosition(2, 6, 0);
    const right = planetPose(p, 4.9, 1);
    const left = planetPose(p, 4.9, -1);
    expect(Math.hypot(right.pos[0] - p[0], right.pos[1] - p[1], right.pos[2] - p[2])).toBeCloseTo(4.9, 5);
    expect(right.look).not.toEqual(left.look);
    expect(tourSegment(0, 6)).toEqual({ from: 0, to: 1, t: 0 });
    expect(tourSegment(1.1, 6).t).toBe(0); // hold on world 1 while its caption is read
    expect(tourSegment(1.95, 6).t).toBe(1);
    expect(tourSegment(6, 6)).toEqual({ from: 5, to: 6, t: 1 });
    expect(activeTourWorld(0.2, 6)).toBe(-1);
    expect(activeTourWorld(1, 6)).toBe(0);
    expect(activeTourWorld(6, 6)).toBe(5);
  });

  it('measures scroll progress and eases the fly-in', () => {
    expect(sectionProgress(0, 3000, 1000)).toBe(0);
    expect(sectionProgress(-1000, 3000, 1000)).toBe(0.5);
    expect(sectionProgress(-5000, 3000, 1000)).toBe(1);
    let last = -1;
    for (let t = 0; t <= 1.3; t += 0.1) {
      const e = flyEase(t);
      expect(e).toBeGreaterThanOrEqual(last);
      last = e;
    }
    expect(flyEase(2)).toBe(1);
  });
});

describe('WebGL capability (phones and weak devices keep the 2D poster)', () => {
  const desk: CapabilityInput = { search: '', reducedMotion: false, finePointer: true, width: 1440, tier: 'high', saveData: false, renderer: 'ANGLE (NVIDIA)' };
  it('runs the universe on a capable desktop only', () => {
    expect(flagshipMode(desk)).toBe('3d');
    expect(flagshipMode({ ...desk, reducedMotion: true })).toBe('2d');
    expect(flagshipMode({ ...desk, finePointer: false })).toBe('2d');
    expect(flagshipMode({ ...desk, width: 900 })).toBe('2d');
    expect(flagshipMode({ ...desk, tier: 'low' })).toBe('2d');
    expect(flagshipMode({ ...desk, saveData: true })).toBe('2d');
    expect(flagshipMode({ ...desk, renderer: null })).toBe('2d');
    expect(flagshipMode({ ...desk, renderer: 'Google SwiftShader' })).toBe('2d');
  });
  it('honours ?gl=0 / ?gl=1 for QA', () => {
    expect(flagshipMode({ ...desk, search: '?gl=0' })).toBe('2d');
    expect(flagshipMode({ ...desk, reducedMotion: true, renderer: 'SwiftShader', search: '?gl=1' })).toBe('3d');
    expect(flagshipMode({ ...desk, search: '?gl=1', renderer: null })).toBe('2d');
  });
});

describe('prompt box', () => {
  it('builds the world route with the idea', () => {
    expect(promptRoute('game', '  a racing game ')).toBe('/studio?type=game&prompt=a%20racing%20game');
    expect(promptRoute('web', '')).toBe('/website-builder');
    expect(promptRoute('threeD', 'x'.repeat(600))).toBe(`/studio/asset3d?prompt=${'x'.repeat(500)}`);
  });

  it('campaign: submitting opens "Coming soon — register your email" and never leaves the page', async () => {
    vi.doMock('../launch/campaign', async (orig) => ({ ...(await orig<typeof import('../launch/campaign')>()), CAMPAIGN_MODE: true }));
    const { default: PromptBox } = await import('./PromptBox');
    const gates: unknown[] = [];
    const on = (e: Event) => gates.push((e as CustomEvent).detail);
    window.addEventListener(OPEN_GUEST_GATE_EVENT, on);
    function Where() { return <p data-testid="where">{useLocation().pathname}</p>; }
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes><Route path="*" element={<><PromptBox motion={false} /><Where /></>} /></Routes>
      </MemoryRouter>,
    );
    const form = screen.getByTestId('hero-prompt');
    expect(form).toHaveTextContent(/register your email/i);
    fireEvent.change(within(form).getByRole('textbox'), { target: { value: 'neon city site' } });
    fireEvent.click(within(form).getByRole('radio', { name: /web/i }));
    fireEvent.keyDown(within(form).getByRole('textbox'), { key: 'Enter' });
    expect(gates).toEqual([{ redirect: '/website-builder?prompt=neon%20city%20site' }]);
    expect(screen.getByTestId('where')).toHaveTextContent('/');
    window.removeEventListener(OPEN_GUEST_GATE_EVENT, on);
  });
});
