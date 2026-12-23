// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import i18n from '../i18n/config';

const connectSpace = vi.fn();
const generateImage = vi.fn();
const imageTo3d = vi.fn();

vi.mock('./hfSpaces', async () => {
  const real = await vi.importActual<typeof import('./hfSpaces')>('./hfSpaces');
  return { ...real, connectSpace: (...a: unknown[]) => connectSpace(...a), generateImage: (...a: unknown[]) => generateImage(...a), imageTo3d: (...a: unknown[]) => imageTo3d(...a) };
});
vi.mock('./ModelViewer', () => ({ default: ({ label }: { label: string }) => <div data-testid="model-viewer">{label}</div> }));

import { HfLiveCard } from './HfTryPanel';
import { classifyHfError, spaceFor } from './hfSpaces';

const Soon = () => <><span>Needs a live model / GPU</span><h3>Image</h3></>;

describe('Hugging Face Space config and errors', () => {
  it('defaults to the SINA Spaces, accepts overrides and can be switched off', () => {
    expect(spaceFor('image', undefined)).toBe('sinasaket3535/sina-image');
    expect(spaceFor('character', undefined)).toBe('sinasaket3535/sina-3d');
    expect(spaceFor('image', 'me/other')).toBe('me/other');
    expect(spaceFor('image', 'off')).toBeNull();
    expect(spaceFor('image', 'https://evil.example')).toBeNull();
  });

  it('classifies quota, asleep and refusal errors honestly', () => {
    expect(classifyHfError(new Error('You have exceeded your GPU quota (60s requested vs. 12s left)'))).toBe('quota');
    expect(classifyHfError({ message: 'Space is sleeping' })).toBe('asleep');
    expect(classifyHfError(new Error('connect timed out'))).toBe('asleep');
    expect(classifyHfError(new Error('This prompt is not allowed by the SINA safety policy'))).toBe('refused');
    expect(classifyHfError(new TypeError('Failed to fetch'))).toBe('network');
  });
});

describe('HfLiveCard', () => {
  afterEach(() => cleanup());
  beforeEach(async () => {
    connectSpace.mockReset(); generateImage.mockReset(); imageTo3d.mockReset();
    await i18n.changeLanguage('en');
  });

  it('shows the coming-soon card and makes no request until the visitor asks', () => {
    render(<HfLiveCard kind="image"><Soon /></HfLiveCard>);
    expect(screen.getByText(/Needs a live model/)).toBeInTheDocument();
    expect(screen.getByTestId('hf-try-image')).toHaveTextContent('Try it live');
    expect(screen.getByText(/small daily allowance/)).toBeInTheDocument();
    expect(connectSpace).not.toHaveBeenCalled();
  });

  it('falls back to coming soon with a quota reason and no retry button', async () => {
    connectSpace.mockRejectedValue(new Error('You have exceeded your free GPU quota'));
    render(<HfLiveCard kind="image"><Soon /></HfLiveCard>);
    await act(async () => { fireEvent.click(screen.getByTestId('hf-try-image')); });
    expect(screen.getByTestId('hf-fail-image')).toHaveTextContent(/free allowance for this browser is used up/);
    expect(screen.getByText(/Needs a live model/)).toBeInTheDocument();
    expect(screen.queryByText('Try again')).toBeNull();
  });

  it('offers a retry when the Space is asleep', async () => {
    connectSpace.mockRejectedValueOnce(new Error('Space is sleeping')).mockResolvedValueOnce({});
    render(<HfLiveCard kind="image"><Soon /></HfLiveCard>);
    await act(async () => { fireEvent.click(screen.getByTestId('hf-try-image')); });
    expect(screen.getByTestId('hf-fail-image')).toHaveTextContent(/waking up/);
    await act(async () => { fireEvent.click(screen.getByText('Try again')); });
    expect(screen.getByTestId('hf-image-prompt')).toBeInTheDocument();
  });

  it('generates an image, then chains it into the 3D panel', async () => {
    connectSpace.mockResolvedValue({});
    generateImage.mockResolvedValue({ url: 'https://x.hf.space/gradio_api/file=/tmp/a.webp', seed: 42, note: '1024x1024 · 9 steps' });
    imageTo3d.mockResolvedValue({ url: 'https://y.hf.space/gradio_api/file=/tmp/m.glb', info: '10 vertices' });
    render(<><HfLiveCard kind="image"><Soon /></HfLiveCard><HfLiveCard kind="character"><Soon /></HfLiveCard></>);
    await act(async () => { fireEvent.click(screen.getByTestId('hf-try-image')); });
    fireEvent.change(screen.getByTestId('hf-image-prompt'), { target: { value: 'یک گربه نارنجی' } });
    await act(async () => { fireEvent.click(screen.getByTestId('hf-image-go')); });
    expect(generateImage).toHaveBeenCalledWith('sinasaket3535/sina-image', 'یک گربه نارنجی');
    expect(screen.getByTestId('hf-image-result')).toHaveAttribute('src', 'https://x.hf.space/gradio_api/file=/tmp/a.webp');

    await act(async () => { fireEvent.click(screen.getByTestId('hf-try-character')); });
    await act(async () => { fireEvent.click(screen.getByTestId('hf-3d-chain')); });
    expect(imageTo3d).toHaveBeenCalledWith('sinasaket3535/sina-3d', 'https://x.hf.space/gradio_api/file=/tmp/a.webp');
    expect(await screen.findByTestId('model-viewer')).toHaveTextContent('Your 3D model');
    expect(screen.getByTestId('hf-3d-download')).toHaveAttribute('href', 'https://y.hf.space/gradio_api/file=/tmp/m.glb');
  });

  it('puts coming soon back when a generation runs out of quota', async () => {
    connectSpace.mockResolvedValue({});
    generateImage.mockRejectedValue(new Error('ZeroGPU quota exceeded'));
    render(<HfLiveCard kind="image"><Soon /></HfLiveCard>);
    await act(async () => { fireEvent.click(screen.getByTestId('hf-try-image')); });
    fireEvent.change(screen.getByTestId('hf-image-prompt'), { target: { value: 'a teapot' } });
    await act(async () => { fireEvent.click(screen.getByTestId('hf-image-go')); });
    expect(screen.getByTestId('hf-fail-image')).toHaveTextContent(/allowance for this browser is used up/);
    expect(screen.getByText(/Needs a live model/)).toBeInTheDocument();
  });
});
