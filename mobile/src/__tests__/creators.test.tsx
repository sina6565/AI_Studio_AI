import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import i18n from '../i18n/config';
import WorldScreen, { fadeBands } from '../screens/WorldScreen';
import GuideScreen from '../screens/GuideScreen';
import SinaAvatar from '../components/SinaAvatar';
import { routeIdea, GUIDE_TOPICS } from '../guide';
import {
  characterPortraitPrompt,
  characterVoiceLine,
  formatBytes,
  isCreatorWorld,
  resolveMode,
  sfxPrompt,
  videoKeyframePrompt,
} from '../creators';
import { readJob } from '../hooks/useJobWatcher';
import en from '../i18n/locales/en.json';
import fa from '../i18n/locales/fa.json';

jest.mock('expo-audio', () => ({
  createAudioPlayer: jest.fn(() => ({ play: jest.fn(), pause: jest.fn(), remove: jest.fn() })),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-native-async-storage/async-storage', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => true,
}));

let mockAuthenticated = true;
jest.mock('../context/AuthContext', () => ({
  useAuth: () => ({ authenticated: mockAuthenticated, signIn: jest.fn(), signOut: jest.fn() }),
}));

const mock = {
  createImage: jest.fn(),
  createVideo: jest.fn(),
  createAudio: jest.fn(),
  createAsset3D: jest.fn(),
  synthesizeSpeech: jest.fn(),
  getJobStatus: jest.fn(),
  getServerProviders: jest.fn(),
  getVoices: jest.fn(),
  getAsset3DCapabilities: jest.fn(),
  getAsset3DDownload: jest.fn(),
  getGameGenres: jest.fn(),
};
jest.mock('../services/api', () => {
  const actual = jest.requireActual('../services/api');
  return {
    ...actual,
    __esModule: true,
    default: new Proxy({}, { get: (_t, key: string) => (...args: unknown[]) => (mock as Record<string, jest.Mock>)[key]?.(...args) }),
  };
});

// first renders are cold (assets + i18n) and job polling waits real time; generous on slow CI runners
jest.setTimeout(30000);

function nav() {
  return { navigate: jest.fn(), setParams: jest.fn(), goBack: jest.fn(), canGoBack: jest.fn(() => true) };
}

async function renderWorld(world: string, params: Record<string, unknown> = {}) {
  const navigation = nav();
  const route = { key: 'world', name: 'World', params: { world, ...params } };
  const utils = await render(<WorldScreen navigation={navigation as never} route={route as never} />);
  return { navigation, ...utils };
}

beforeEach(async () => {
  mockAuthenticated = true;
  Object.values(mock).forEach((fn) => fn.mockReset());
  mock.getServerProviders.mockResolvedValue({ pollinations: { healthy: true } });
  mock.getVoices.mockResolvedValue({ piperAvailable: true, voices: [{ id: 'fa_IR-amir-medium', name: 'Amir', provider: 'piper', language: 'fa', enabled: true }] });
  mock.getAsset3DCapabilities.mockResolvedValue({ procedural: { enabled: true }, gpuWorker: { enabled: false, healthy: false } });
  mock.getGameGenres.mockResolvedValue([]);
  mock.getJobStatus.mockResolvedValue({ status: 'processing', progress: { percentage: 30, stage: 'generating' } });
  await i18n.changeLanguage('en');
});

describe('Video world', () => {
  it('says honestly that video needs a GPU provider and offers a working keyframe', async () => {
    const { unmount } = await renderWorld('video', { prompt: 'a golden film reel in a nebula' });
    expect(await screen.findByTestId('needs-gpu-video')).toBeTruthy();
    expect(screen.getByText('Video model: not hosted yet (needs a GPU)')).toBeTruthy();
    // the render button is off: nothing is sent, nothing fake is shown
    await fireEvent.press(screen.getByTestId('creator-submit'));
    expect(mock.createVideo).not.toHaveBeenCalled();

    mock.createImage.mockResolvedValue({ jobId: 'img-1', status: 'queued', createdAt: 'now' });
    await fireEvent.press(screen.getByTestId('needs-alternative'));
    await fireEvent.press(screen.getByTestId('creator-submit'));
    expect(mock.createImage).toHaveBeenCalledWith({
      prompt: videoKeyframePrompt('a golden film reel in a nebula'),
      size: '1024x576',
    });
    expect(await screen.findByTestId('creator-job')).toBeTruthy();
    await unmount();
  });

  it('sends a text-to-video job when a video provider is online', async () => {
    mock.getServerProviders.mockResolvedValue({ agnes: { healthy: true } });
    mock.createVideo.mockResolvedValue({ jobId: 'vid-1', status: 'queued', createdAt: 'now' });
    const { unmount } = await renderWorld('video', { prompt: 'rainy street at night' });
    expect(await screen.findByText('Video model online')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('aspect-tall'));
    await fireEvent.press(screen.getByTestId('seconds-8'));
    await fireEvent.press(screen.getByTestId('creator-submit'));
    expect(mock.createVideo).toHaveBeenCalledWith({ prompt: 'rainy street at night', duration: 8, resolution: '720x1280' });
    await unmount();
  });
});

describe('Audio world', () => {
  it('plays and pauses the generated audio result in the app', async () => {
    mock.createAudio.mockResolvedValue({ jobId: 'aud-player', status: 'queued', createdAt: 'now' });
    mock.getJobStatus.mockResolvedValue({
      status: 'completed',
      progress: { percentage: 100, stage: 'completed' },
      output: { url: 'data:audio/wav;base64,AAAA', format: 'audio/wav', metadata: { kind: 'music', mood: 'calm', bpm: 90 } },
    });
    const { unmount } = await renderWorld('audio');
    await fireEvent.press(screen.getByTestId('idea-0'));
    await fireEvent.press(screen.getByTestId('creator-submit'));
    expect(await screen.findByTestId('audio-play')).toBeTruthy();
    const audio = require('expo-audio') as { createAudioPlayer: jest.Mock };
    expect(audio.createAudioPlayer).toHaveBeenCalledWith('data:audio/wav;base64,AAAA');
    const player = audio.createAudioPlayer.mock.results[0].value as { play: jest.Mock; pause: jest.Mock };
    await fireEvent.press(screen.getByTestId('audio-play'));
    expect(player.play).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId('audio-pause')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('audio-pause'));
    expect(player.pause).toHaveBeenCalledTimes(1);
    await unmount();
  });

  it('composes music and shows the finished track from the job', async () => {
    mock.createAudio.mockResolvedValue({ jobId: 'aud-1', status: 'queued', createdAt: 'now' });
    mock.getJobStatus.mockResolvedValue({
      status: 'completed',
      progress: { percentage: 100, stage: 'completed' },
      output: { url: 'data:audio/wav;base64,AAAA', format: 'audio/wav', metadata: { kind: 'music', mood: 'epic', bpm: 132 } },
    });
    const { unmount } = await renderWorld('audio');
    await fireEvent.press(screen.getByTestId('idea-0'));
    await fireEvent.press(screen.getByTestId('seconds-60'));
    await fireEvent.press(screen.getByTestId('creator-submit'));
    expect(mock.createAudio).toHaveBeenCalledWith({ prompt: 'Epic heroic space battle', duration: 60 });
    expect(await screen.findByText('Music · mood epic · 132 BPM', {}, { timeout: 4000 })).toBeTruthy();
    await unmount();
  });

  it('makes an explicit sound effect the backend recognises, in Persian', async () => {
    await i18n.changeLanguage('fa');
    mock.createAudio.mockResolvedValue({ jobId: 'aud-2', status: 'queued', createdAt: 'now' });
    const { unmount } = await renderWorld('audio', { mode: 'sfx' });
    await fireEvent.press(screen.getByTestId('sfx-pickup'));
    await fireEvent.press(screen.getByTestId('creator-submit'));
    expect(mock.createAudio).toHaveBeenCalledWith({ prompt: 'جلوه صوتی جمع کردن سکه', duration: undefined });
    await unmount();
  });

  it('speaks text with a server voice, and reports a missing speech provider honestly', async () => {
    mock.synthesizeSpeech.mockResolvedValueOnce({ provider: 'piper', voice: 'fa_IR-amir-medium', language: 'fa', format: 'audio/wav', size: 20480, latencyMs: 900, url: 'data:audio/wav;base64,AA' });
    const { unmount } = await renderWorld('audio', { mode: 'voice', prompt: 'سلام دنیا' });
    await fireEvent.press(await screen.findByTestId('voice-fa_IR-amir-medium'));
    await fireEvent.press(screen.getByTestId('creator-submit'));
    expect(mock.synthesizeSpeech).toHaveBeenCalledWith('سلام دنیا', { voice: 'fa_IR-amir-medium', language: 'fa' });
    expect(await screen.findByText('piper · fa_IR-amir-medium · 20.0 KB · 900 ms')).toBeTruthy();

    mock.synthesizeSpeech.mockRejectedValueOnce({ response: { status: 503, data: { error: { code: 'TTS_UNAVAILABLE', message: 'No text-to-speech provider is enabled' } } } });
    await fireEvent.press(screen.getByTestId('creator-submit'));
    expect(await screen.findByTestId('needs-tts')).toBeTruthy();
    await unmount();
  });
});

describe('Character world', () => {
  it('paints a portrait from name, idea and style, and shows the image the job returns', async () => {
    mock.createImage.mockResolvedValue({ jobId: 'img-9', status: 'queued', createdAt: 'now' });
    mock.getJobStatus.mockResolvedValue({ status: 'completed', output: { url: 'data:image/png;base64,iVBOR', format: 'image/png' } });
    const { unmount } = await renderWorld('character', { prompt: 'a brave desert courier' });
    await fireEvent.changeText(screen.getByTestId('creator-name'), 'Tara');
    await fireEvent.press(screen.getByTestId('style-anime'));
    await fireEvent.press(screen.getByTestId('creator-submit'));
    expect(mock.createImage).toHaveBeenCalledWith({
      prompt: characterPortraitPrompt({ name: 'Tara', concept: 'a brave desert courier', style: 'anime' }),
      size: '768x1024',
    });
    expect(await screen.findByTestId('creator-image', {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByTestId('character-rig')).toBeTruthy();
    await unmount();
  });

  it('builds a 3D figure through the 3D pipeline', async () => {
    mock.createAsset3D.mockResolvedValue({ jobId: 'a3d-1', status: 'queued', createdAt: 'now' });
    const { unmount } = await renderWorld('character', { prompt: 'robot knight', mode: 'figure' });
    await fireEvent.press(screen.getByTestId('creator-submit'));
    expect(mock.createAsset3D).toHaveBeenCalledWith({ prompt: 'robot knight character figure', mode: 'auto', heightM: 1.8, purpose: 'character' });
    await unmount();
  });
});

describe('3D world', () => {
  it('builds a GLB and opens its download link when done', async () => {
    mock.createAsset3D.mockResolvedValue({ jobId: 'a3d-2', status: 'queued', createdAt: 'now' });
    mock.getJobStatus.mockResolvedValue({
      status: 'completed',
      output: { url: '/api/v1/assets3d/a3d-2/model.glb', format: 'model/gltf-binary', metadata: { mode: 'procedural', plan: { kind: 'crystal' }, stats: { triangles: 412 } } },
    });
    mock.getAsset3DDownload.mockResolvedValue({ url: 'https://example.test/model.glb', expiresInSeconds: 600 });
    const { unmount } = await renderWorld('threeD', { prompt: 'a glowing blue crystal' });
    await fireEvent.press(screen.getByTestId('mode-procedural'));
    await fireEvent.press(screen.getByTestId('height-prop'));
    await fireEvent.press(screen.getByTestId('creator-submit'));
    expect(mock.createAsset3D).toHaveBeenCalledWith({ prompt: 'a glowing blue crystal', mode: 'procedural', heightM: 0.5 });
    expect(await screen.findByText('crystal · 412 triangles · procedural', {}, { timeout: 4000 })).toBeTruthy();
    await fireEvent.press(screen.getByTestId('open-glb'));
    await waitFor(() => expect(mock.getAsset3DDownload).toHaveBeenCalledWith('a3d-2'));
    await unmount();
  });

  it('blocks GPU mode while the GPU worker is not hosted and points to the free builder', async () => {
    const { unmount } = await renderWorld('threeD', { prompt: 'a wooden chest', mode: 'gpu' });
    expect(await screen.findByTestId('needs-gpu-3d')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('creator-submit'));
    expect(mock.createAsset3D).not.toHaveBeenCalled();
    await unmount();
  });
});

describe('RTL', () => {
  it('mirrors the world top bar in Persian', async () => {
    await i18n.changeLanguage('fa');
    const { unmount } = await renderWorld('game');
    const style = [screen.getByTestId('world-topbar').props.style].flat(3).filter(Boolean);
    expect(style.some((s: { flexDirection?: string }) => s.flexDirection === 'row-reverse')).toBe(true);
    await unmount();
  });
});

describe('SINA guide', () => {
  it('greets, asks what to make, and opens the chosen world with an idea', async () => {
    const navigation = nav();
    const { unmount } = await render(<GuideScreen navigation={navigation as never} route={{ key: 'g', name: 'Guide' } as never} />);
    expect(screen.getByTestId('guide-avatar', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('What shall we make today?')).toBeTruthy();
    for (const topic of GUIDE_TOPICS) expect(screen.getByTestId(`guide-chip-${topic.id}`)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('guide-chip-music'));
    expect(screen.getByTestId('guide-topic-music')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('guide-idea-0'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('World', { world: 'audio', mode: 'music', prompt: 'An epic, heroic space battle theme' });

    await fireEvent.press(screen.getByTestId('guide-chip-threeD'));
    await fireEvent.press(screen.getByTestId('guide-open'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('World', { world: 'threeD' });

    await fireEvent.press(screen.getByTestId('guide-chip-jobs'));
    await fireEvent.press(screen.getByTestId('guide-open'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('Main', { screen: 'Jobs' });
    await unmount();
  });

  it('routes a typed Persian idea to the right world', async () => {
    await i18n.changeLanguage('fa');
    const navigation = nav();
    const { unmount } = await render(<GuideScreen navigation={navigation as never} route={{ key: 'g', name: 'Guide' } as never} />);
    expect(screen.getByText('امروز چه بسازیم؟')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('guide-idea'), 'یک آهنگ آرام برای کافه');
    await fireEvent.press(screen.getByTestId('guide-ask'));
    expect(screen.getByTestId('guide-topic-music')).toBeTruthy();
    await unmount();
  });

  it('renders the avatar still and talking without crashing', async () => {
    const a = await render(<SinaAvatar size={120} talking active={false} testID="a" />);
    expect(screen.getByTestId('a', { includeHiddenElements: true })).toBeTruthy();
    await a.unmount();
  });
});

describe('pure helpers', () => {
  it('routes ideas in English and Persian', () => {
    expect(routeIdea('a platformer game about a cat')).toBe('game');
    expect(routeIdea('سایت فروشگاه لباس')).toBe('web');
    expect(routeIdea('epic soundtrack for a trailer')).toBe('music');
    expect(routeIdea('a low poly 3D model of a tree')).toBe('threeD');
    expect(routeIdea('یک شخصیت جنگجو')).toBe('character');
    expect(routeIdea('یک ویدئوی کوتاه از غروب')).toBe('video');
    expect(routeIdea('please narrate my story')).toBe('voice');
    expect(routeIdea('hello')).toBeNull();
  });

  it('builds prompts the backend reads correctly', () => {
    expect(sfxPrompt('explosion', 'en')).toBe('explosion sound effect');
    expect(sfxPrompt('jump', 'fa', 'کوتاه')).toBe('جلوه صوتی پرش — کوتاه');
    expect(characterVoiceLine({ name: 'تارا', concept: 'x', style: 'painted' }, 'fa')).toContain('تارا');
    expect(characterPortraitPrompt({ concept: 'wizard', style: 'pixel' })).toContain('pixel art');
    expect(resolveMode('audio', 'voice')).toBe('voice');
    expect(resolveMode('audio', 'nope')).toBe('music');
    expect(isCreatorWorld('threeD')).toBe(true);
    expect(isCreatorWorld('game')).toBe(false);
    expect(formatBytes(2048)).toBe('2.0 KB');
  });

  it('reads job documents of either shape', () => {
    expect(readJob({ status: 'completed', result: { contentUrl: 'x', format: 'image/png' } } as never)).toMatchObject({ status: 'completed', url: 'x', format: 'image/png' });
    expect(readJob({ status: 'processing', progress: 40 } as never).percent).toBe(40);
  });

  it('fades edges with a smooth, seam-free ramp', () => {
    const bands = fadeBands(96);
    expect(bands[0].height).toBe(96);
    // every band starts at the edge and they only get shorter
    for (let i = 1; i < bands.length; i += 1) expect(bands[i].height).toBeLessThan(bands[i - 1].height);
    const total = 1 - bands.reduce((acc, b) => acc * (1 - b.opacity), 1);
    expect(total).toBeGreaterThan(0.8);
    expect(total).toBeLessThanOrEqual(0.93);
  });

  it('has the same guide and creator keys in English and Persian', () => {
    const keys = (o: unknown, p = ''): string[] =>
      o && typeof o === 'object' && !Array.isArray(o)
        ? Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => keys(v, p ? `${p}.${k}` : k))
        : [p];
    expect(keys(fa.guide).sort()).toEqual(keys(en.guide).sort());
    expect(keys(fa.create).sort()).toEqual(keys(en.create).sort());
    expect(keys(fa).sort()).toEqual(keys(en).sort());
  });
});
