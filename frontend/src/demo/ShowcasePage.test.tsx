// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n/config';
import ShowcasePage from './ShowcasePage';

vi.mock('./ModelViewer', () => ({ default: ({ label }: { label: string }) => <div data-testid="model-viewer">{label}</div> }));

const manifest = {
  generatedAt: '2026-12-15T00:00:00.000Z',
  commit: 'abcdef1234567',
  engine: { path: 'games/engine/', files: ['godot.js'], template: 'web_nothreads_release' },
  presets: [
    {
      id: 'forest',
      label: { en: 'Enchanted forest', fa: 'جنگل جادویی' },
      prompt: { en: 'An enchanted forest adventure', fa: 'یک ماجراجویی در جنگل جادویی' },
      outputs: {
        audio: {
          music: { path: 'audio/forest-music.wav', bytes: 100, prompt: 'happy forest music', duration: 24, mood: 'happy', bpm: 137, seed: 's', provider: 'sina-procedural-audio', license: 'l', ms: 60 },
          sfx: [{ path: 'audio/forest-jump.wav', bytes: 10, prompt: 'jump sound effect', kind: 'jump', duration: 0.2 }],
        },
        model: { path: 'models/forest.glb', bytes: 1000, prompt: 'a magical tree', provider: 'sina-procedural', kind: 'tree', triangles: 1640, license: 'l', ms: 60 },
        voice: { available: true, path: 'voice/forest-fa.wav', bytes: 100, text: 'به جنگل جادویی خوش آمدید.', provider: 'piper', voice: 'fa_IR-amir-medium', license: 'CC0', ms: 900 },
        site: {
          en: { path: 'sites/forest-en.html', bytes: 5000, generator: 'sina-local-website-builder', engine: 'template' },
          fa: { path: 'sites/forest-fa.html', bytes: 5000, generator: 'sina-local-website-builder', engine: 'template' },
        },
        game: {
          en: { path: 'games/forest-en/index.html', bytes: 600000, prompt: 'A platformer', genre: 'platformer2d', title: 'Enchanted Forest Golden Leap', selfTest: true, soakClean: true, buildScore: 100, ms: 4000 },
        },
      },
      plan: { genre: 'platformer2d', musicMood: 'happy', bpm: 137, modelKind: 'tree' },
    },
  ],
};

beforeEach(async () => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('prefers-reduced-motion'), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }));
  Element.prototype.scrollIntoView = vi.fn();
  global.fetch = vi.fn(async (url: string) => (String(url).endsWith('manifest.json')
    ? new Response(JSON.stringify(manifest))
    : new Response(new ArrayBuffer(8)))) as unknown as typeof fetch;
  await act(async () => { await i18n.changeLanguage('en'); });
});

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const renderPage = async () => {
  render(<MemoryRouter><ShowcasePage /></MemoryRouter>);
  await screen.findByTestId('demo-preset-forest');
};

describe('ShowcasePage', () => {
  it('shows the preview label, the presets and the prompt', async () => {
    await renderPage();
    expect(screen.getByRole('note')).toHaveTextContent(/Public demo/);
    expect(screen.getByTestId('demo-preset-forest')).toHaveTextContent('Enchanted forest');
    await waitFor(() => expect(screen.getByTestId('demo-prompt')).toHaveValue('An enchanted forest adventure'));
  });

  it('reveals the pre-generated universe with provenance, and the studio-only worlds as honest early-access cards', async () => {
    await renderPage();
    await act(async () => { fireEvent.click(screen.getByTestId('demo-create')); });
    // The reveal is staged with timers; slow CI runners need more than the 1 s default.
    expect(await screen.findByTestId('demo-outputs', {}, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getByText('Enchanted Forest Golden Leap')).toBeInTheDocument();
    expect(screen.getByText(/Self-test passed/)).toBeInTheDocument();
    // The 3D viewer is code-split (React.lazy), so wait for its chunk instead of assuming it is ready.
    expect(await screen.findByTestId('model-viewer', {}, { timeout: 5000 })).toHaveTextContent('a magical tree');
    expect(screen.getByText('به جنگل جادویی خوش آمدید.')).toBeInTheDocument();
    expect(screen.getByTitle('Generated website')).toHaveAttribute('sandbox', '');
    expect(screen.getByText('In the full studio')).toBeInTheDocument();
    expect(screen.getAllByText(/Plus · early access/)).toHaveLength(3);
    // The game loads only when asked to.
    expect(document.querySelector('iframe.demo-game-frame')).toBeNull();
    fireEvent.click(screen.getByTestId('demo-play-game'));
    expect(document.querySelector('iframe.demo-game-frame')).toHaveAttribute('src', expect.stringMatching(/demo\/games\/forest-en\/index\.html$/));
  });

  it('does not pretend to run a prompt the visitor typed', async () => {
    await renderPage();
    fireEvent.change(screen.getByTestId('demo-prompt'), { target: { value: 'my own idea' } });
    fireEvent.click(screen.getByTestId('demo-create'));
    expect(screen.getByRole('status')).toHaveTextContent(/only replay its prepared ideas/);
    expect(screen.queryByTestId('demo-outputs')).toBeNull();
  });

  it('switches to Persian', async () => {
    await renderPage();
    await act(async () => { await i18n.changeLanguage('fa'); });
    expect(screen.getByTestId('demo-preset-forest')).toHaveTextContent('جنگل جادویی');
    expect(screen.getByText('از یک ایده تا یک جهان کامل')).toBeInTheDocument();
  });
});
