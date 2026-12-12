// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import SinaReelMark from './SinaReelMark';

describe('SinaReelMark', () => {
  it('is decorative by default and labelled when given a title', () => {
    const { container, rerender } = render(<SinaReelMark />);
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    rerender(<SinaReelMark title="SINA AI STUDIO" />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('role')).toBe('img');
    expect(svg?.getAttribute('aria-label')).toBe('SINA AI STUDIO');
  });

  it('keeps gradient ids unique when several marks share a page', () => {
    const { container } = render(
      <>
        <SinaReelMark />
        <SinaReelMark />
      </>,
    );
    const ids = Array.from(container.querySelectorAll('linearGradient')).map((g) => g.id);
    expect(ids).toHaveLength(6);
    expect(new Set(ids).size).toBe(6);
    // Every url(#…) reference points at a gradient inside the same svg.
    container.querySelectorAll('svg').forEach((svg) => {
      const own = new Set(Array.from(svg.querySelectorAll('linearGradient')).map((g) => g.id));
      svg.querySelectorAll('path').forEach((p) => {
        const m = /url\(#([^)]+)\)/.exec(p.getAttribute('stroke') || '');
        if (m) expect(own.has(m[1])).toBe(true);
      });
    });
  });
});
