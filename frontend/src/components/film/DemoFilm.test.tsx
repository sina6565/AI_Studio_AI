// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '../../i18n/config';
import DemoFilm, { FilmModal } from './DemoFilm';

afterEach(cleanup);

describe('<DemoFilm>', () => {
  it('starts muted, loops, loads nothing up front, and turns sound on only on a tap', () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    render(<DemoFilm />);
    const video = document.querySelector('video') as HTMLVideoElement;
    expect(video.muted).toBe(true);
    expect(video.loop).toBe(true);
    expect(video.getAttribute('preload')).toBe('none');
    expect(video.getAttribute('poster')).toMatch(/sina-promo-v2-en-poster\.webp$/);
    fireEvent.click(screen.getByTestId('demo-film-sound'));
    expect(video.muted).toBe(false);
    expect(play).toHaveBeenCalled();
    play.mockRestore();
  });

  it('opens in a dialog and closes with Escape', () => {
    const onClose = vi.fn();
    render(<FilmModal open onClose={onClose} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
