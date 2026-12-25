import logger from '../utils/logger';
import { AgnesProvider } from './agnes/AgnesProvider';
import { PollinationsProvider } from './pollinations/PollinationsProvider';
import { AIHordeProvider, aiHordeOptionsFromEnv } from './aihorde/AIHordeProvider';
import { GroqProvider } from './groq/GroqProvider';
import { GeminiProvider } from './gemini/GeminiProvider';
import { NvidiaNimProvider } from './nvidia/NvidiaNimProvider';
import { ProviderPool } from './ProviderPool';
import { ImageProviderPool } from './ImageProviderPool';
import { SpeechProviderPool } from './SpeechProviderPool';
import { PiperTTSProvider } from './piper/PiperTTSProvider';
import { SinaProceduralAudioProvider } from './sinaAudio/SinaProceduralAudioProvider';
import { CloudflareWorkersAIProvider } from './cloudflare/CloudflareWorkersAIProvider';
import { OpenCodeFreeProvider } from './opencode/OpenCodeFreeProvider';
import { OpenCodeZenProvider } from './opencode/OpenCodeZenProvider';
import { OpenCodeACPProvider } from './opencode/OpenCodeACPProvider';
import { OpenRouterProvider, OPENROUTER_DEFAULT_FREE_MODEL } from './openrouter/OpenRouterProvider';
import { listOpenRouterFreeModels, pickFreeModel } from './openrouter/freeModels';
import { nemotronAdvisorFromEnv, NemotronRoutingAdvisor } from './openrouter/NemotronRoutingAdvisor';
import { HuggingFaceProvider } from './huggingface/HuggingFaceProvider';
import { HfSpaceImageProvider, hfSpaceImageConfigFromEnv } from './hfSpaces/HfSpaceImageProvider';
import { HfSpaceMusicProvider, hfSpaceMusicConfigFromEnv } from './hfSpaces/HfSpaceMusicProvider';
import { QwenCloudProvider } from './qwen/QwenCloudProvider';
import { MiniMaxProvider } from './minimax/MiniMaxProvider';
import { firstEnv } from './openaiCompatible/OpenAICompatibleTextProvider';
import { IProvider } from './interfaces/IProvider';
import { OpenAIProvider } from './openai/OpenAIProvider';
import { StabilityProvider } from './stability/StabilityProvider';
import { ReplicateProvider } from './replicate/ReplicateProvider';

/** Key aliases accepted for each hosted text route (first non-empty wins). */
export const GEMINI_KEY_ENV = ['GOOGLE_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_GEMINI_API_KEY'];
export const OPENROUTER_KEY_ENV = ['OPENROUTER_API_KEY'];
export const QWEN_KEY_ENV = ['QWEN_API_KEY', 'DASHSCOPE_API_KEY'];
export const MINIMAX_KEY_ENV = ['MINIMAX_API_KEY'];
export const HUGGINGFACE_KEY_ENV = ['HF_TOKEN', 'HUGGINGFACE_API_KEY', 'HUGGING_FACE_TOKEN', 'HUGGINGFACEHUB_API_TOKEN', 'HUGGINGFACE_TOKEN'];

/**
 * A key-based route is on when its key is set, unless its *_ENABLED flag is
 * explicitly "false". An explicit "true" with no key still fails cleanly later.
 */
function keyRouteEnabled(flag: string | undefined, key: string): boolean {
  if (flag === 'false') return false;
  if (flag === 'true') return true;
  return Boolean(key);
}

class ProviderRegistry {
  private providers = new Map<string, IProvider>();
  private routingAdvisor: NemotronRoutingAdvisor | undefined | null = null;

  /**
   * Nemotron routing advisor (issue #209): only with NEMOTRON_ROUTING_ENABLED=true,
   * an OpenRouter key and a registered OpenRouter route. One shared instance so its
   * cache, daily cap and cooldown apply across pools.
   */
  getRoutingAdvisor(): NemotronRoutingAdvisor | undefined {
    if (this.routingAdvisor === null) {
      const openrouter = this.providers.get('openrouter');
      const decide = openrouter instanceof OpenRouterProvider ? openrouter.decide.bind(openrouter) : undefined;
      this.routingAdvisor = nemotronAdvisorFromEnv(decide);
      if (this.routingAdvisor) logger.info('[ProviderRegistry] Nemotron routing advisor on (advisory, fail-open)', { model: this.routingAdvisor.model });
    }
    return this.routingAdvisor;
  }

  async initializeAll(): Promise<void> {
    try {
      const provider = new AgnesProvider();
      if (process.env.AGNES_ENABLED === 'true') {
        await provider.initialize({
          name: 'agnes',
          apiKey: process.env.AGNES_API_KEY,
          apiUrl: process.env.AGNES_API_URL,
          timeout: Number(process.env.AGNES_TIMEOUT || 300000),
        });
        const credentialsValid = await provider.validateCredentials();
        if (credentialsValid) {
          this.providers.set('agnes', provider);
          logger.info('[ProviderRegistry] Agnes provider initialized successfully');
        } else {
          logger.warn('[ProviderRegistry] Agnes provider credentials validation failed');
        }
      }

      // Pollinations provides keyless text and image generation. It is enabled by default;
      // set POLLINATIONS_ENABLED=false to opt out.
      if (process.env.POLLINATIONS_ENABLED !== 'false') {
        try {
          const pollinations = new PollinationsProvider();
          await pollinations.initialize({
            name: 'pollinations',
            apiUrl: process.env.POLLINATIONS_TEXT_BASE_URL || 'https://text.pollinations.ai',
            timeout: Number(process.env.POLLINATIONS_TIMEOUT || 90000),
          });
          this.providers.set('pollinations', pollinations);
          logger.info('[ProviderRegistry] Pollinations keyless text/image provider initialized');
        } catch (error) {
          logger.warn('[ProviderRegistry] Pollinations initialization skipped', {
            message: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }

      // Cloudflare Workers AI (free tier: 10,000 neurons/day) is the primary image
      // route when CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are both set;
      // it is skipped cleanly otherwise. Text, speech-to-text and TTS are opt-in.
      if (process.env.CLOUDFLARE_AI_ENABLED !== 'false' && CloudflareWorkersAIProvider.isConfigured()) {
        try {
          const cloudflare = new CloudflareWorkersAIProvider({
            enableText: process.env.CLOUDFLARE_AI_TEXT_ENABLED === 'true',
            enableSpeechToText: process.env.CLOUDFLARE_AI_STT_ENABLED === 'true',
            enableTextToSpeech: process.env.CLOUDFLARE_AI_TTS_ENABLED === 'true',
            // On by default since 2026-12-25 (FLUX is English-first; ~1 free neuron per prompt).
            translatePersianPrompts: process.env.CLOUDFLARE_AI_TRANSLATE_PERSIAN_PROMPTS !== 'false',
            capacityCooldownMs: process.env.CLOUDFLARE_AI_CAPACITY_COOLDOWN_MS
              ? Number(process.env.CLOUDFLARE_AI_CAPACITY_COOLDOWN_MS)
              : undefined,
          });
          await cloudflare.initialize({
            name: 'cloudflare-workers-ai',
            timeout: Number(process.env.CLOUDFLARE_AI_TIMEOUT || 60000),
            models: {
              image: process.env.CLOUDFLARE_AI_IMAGE_MODEL || '',
              text: process.env.CLOUDFLARE_AI_TEXT_MODEL || '',
              stt: process.env.CLOUDFLARE_AI_STT_MODEL || '',
              tts: process.env.CLOUDFLARE_AI_TTS_MODEL || '',
            },
          });
          this.providers.set('cloudflare-workers-ai', cloudflare);
          logger.info('[ProviderRegistry] Cloudflare Workers AI provider initialized', {
            capabilities: cloudflare.capabilities,
          });
        } catch (error) {
          logger.warn('[ProviderRegistry] Cloudflare Workers AI initialization skipped', {
            message: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }

      // SINA Image Space (Z-Image-Turbo, Apache-2.0) on free Hugging Face ZeroGPU.
      // RETIRED 2026-12-21 (owner): its ZeroGPU slot now hosts SINA Music; images use
      // Cloudflare Workers AI + Pollinations. Code kept; the Image Pool skips it unless it
      // is named in IMAGE_PROVIDER_FALLBACK_ORDER. Off by default: HF_SPACE_IMAGE_ENABLED=true.
      if (process.env.HF_SPACE_IMAGE_ENABLED === 'true') {
        logger.warn('[ProviderRegistry] hf_space_image is retired (2026-12-21); enable only if its Space is running again');
        try {
          const hfImage = new HfSpaceImageProvider(hfSpaceImageConfigFromEnv());
          await hfImage.initialize();
          this.providers.set('hf_space_image', hfImage);
          logger.info('[ProviderRegistry] hf_space_image (SINA Image Space) initialized');
        } catch (error) {
          logger.warn('[ProviderRegistry] hf_space_image initialization skipped', {
            message: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }

      // AI Horde: free crowdsourced volunteer GPUs (images + short text). Slow, so it
      // is the last fallback: it is registered after every other image route and sits
      // last in the text order (it also declines long and coding requests).
      // Off by default: AI_HORDE_ENABLED=true; AI_HORDE_API_KEY optional (anonymous key otherwise).
      if (process.env.AI_HORDE_ENABLED === 'true') {
        try {
          const horde = new AIHordeProvider(aiHordeOptionsFromEnv());
          this.providers.set('ai-horde', horde);
          logger.info('[ProviderRegistry] AI Horde low-priority fallback initialized', { anonymous: horde.anonymous, capabilities: horde.capabilities });
        } catch (error) {
          logger.warn('[ProviderRegistry] AI Horde initialization skipped', {
            message: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }

      // Piper: free, self-hosted Persian text-to-speech. On by default when the
      // `piper` executable is installed (the Docker image ships it); set
      // PIPER_ENABLED=false to opt out. It runs as a separate GPL process.
      // PIPER_REMOTE_URL (+ PIPER_REMOTE_SECRET) sends synthesis to the engine
      // container instead (deploy/snapdeploy/engine.Dockerfile).
      if (process.env.PIPER_ENABLED !== 'false') {
        try {
          const piper = new PiperTTSProvider();
          await piper.initialize();
          this.providers.set('piper', piper);
          logger.info('[ProviderRegistry] Piper Persian TTS initialized', { defaultVoice: piper.getDefaultVoice(), mode: piper.getMode() });
        } catch (error) {
          logger.info('[ProviderRegistry] Piper TTS skipped', {
            message: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }

      // SINA procedural audio: free, keyless, CPU-only music (SINA Studio Composer:
      // arranged, mixed songs) and sound effects from a prompt (original SINA code).
      // On by default; set SINA_PROCEDURAL_AUDIO_ENABLED=false to opt out.
      // ACE-Step AI music (MIT, free ZeroGPU): on with MUSIC_PROVIDER=acestep, or by itself
      // when a host HF token is set (HF_MUSIC_TOKEN / HF_SPACE_TOKEN / HF_TOKEN) and
      // MUSIC_PROVIDER is unset. Chain: own Space (HF_MUSIC_SPACE) → official public
      // ACE-Step 1.5 Space (HF_MUSIC_PUBLIC_SPACE) → composer, so audio jobs keep one route.
      const sinaAudio = process.env.SINA_PROCEDURAL_AUDIO_ENABLED !== 'false' ? new SinaProceduralAudioProvider() : undefined;
      if (sinaAudio) await sinaAudio.initialize();
      const musicConfig = hfSpaceMusicConfigFromEnv();
      if (musicConfig.enabled) {
        try {
          const music = new HfSpaceMusicProvider(musicConfig, sinaAudio);
          await music.initialize();
          this.providers.set('hf_space_music', music);
          logger.info('[ProviderRegistry] hf_space_music (ACE-Step) initialized', { ownSpace: musicConfig.spaceId || null, publicSpace: musicConfig.publicSpaceId || null, hasToken: Boolean(musicConfig.token), fallback: Boolean(sinaAudio) });
        } catch (error) {
          logger.warn('[ProviderRegistry] hf_space_music initialization skipped', {
            message: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }
      if (sinaAudio && !this.providers.has('hf_space_music')) {
        this.providers.set('sina-procedural-audio', sinaAudio);
        logger.info('[ProviderRegistry] SINA procedural audio provider initialized');
      }

      // Groq is an optional text reasoning route used by the 3D scene-design agent.
      if (process.env.GROQ_ENABLED === 'true') {
        try {
          const groq = new GroqProvider();
          await groq.initialize({
            name: 'groq',
            apiKey: process.env.GROQ_API_KEY,
            apiUrl: process.env.GROQ_BASE_URL,
            timeout: Number(process.env.GROQ_TIMEOUT || 90000),
            models: { text: process.env.GROQ_MODEL || 'openai/gpt-oss-20b' },
          });
          this.providers.set('groq', groq);
          logger.info('[ProviderRegistry] Groq text provider initialized for agent workloads');
        } catch (error) {
          logger.warn('[ProviderRegistry] Groq initialization skipped', {
            message: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }

      // Gemini is the first hosted text route in SINA's default Pool policy.
      // On when a key is set (GEMINI_ENABLED=false opts out); free models only.
      const geminiKey = firstEnv(...GEMINI_KEY_ENV);
      if (keyRouteEnabled(process.env.GEMINI_ENABLED, geminiKey)) {
        try {
          const gemini = new GeminiProvider();
          await gemini.initialize({
            name: 'gemini',
            apiKey: geminiKey,
            apiUrl: process.env.GEMINI_API_URL,
            timeout: Number(process.env.GEMINI_TIMEOUT || 30000),
            models: { text: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite' },
          });
          if (await gemini.validateCredentials()) {
            this.providers.set('gemini', gemini);
            logger.info('[ProviderRegistry] Gemini provider initialized successfully');
          } else {
            logger.warn('[ProviderRegistry] Gemini credentials validation failed');
          }
        } catch (error) {
          logger.error('[ProviderRegistry] Gemini initialization failed; continuing without Gemini', {
            message: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }

      // OpenRouter, free `:free` models only. On when OPENROUTER_API_KEY is set.
      const openRouterKey = firstEnv(...OPENROUTER_KEY_ENV);
      if (keyRouteEnabled(process.env.OPENROUTER_ENABLED, openRouterKey)) {
        try {
          const openrouter = new OpenRouterProvider();
          let openRouterModel = process.env.OPENROUTER_MODEL || '';
          // Opt-in: follow OpenRouter's live $0 list so a retired free model does not break the route.
          if (process.env.OPENROUTER_FREE_MODEL_AUTO === 'true') {
            try {
              const wanted = openRouterModel || OPENROUTER_DEFAULT_FREE_MODEL;
              const picked = pickFreeModel(wanted, await listOpenRouterFreeModels());
              if (picked && picked !== wanted) logger.warn('[ProviderRegistry] OpenRouter free model not listed any more; using a live free model', { wanted, picked });
              if (picked) openRouterModel = picked;
            } catch (error) {
              logger.warn('[ProviderRegistry] OpenRouter live free-model list unavailable; keeping the configured model', {
                message: error instanceof Error ? error.message : 'Unknown error',
              });
            }
          }
          await openrouter.initialize({
            name: 'openrouter',
            apiKey: openRouterKey,
            apiUrl: process.env.OPENROUTER_BASE_URL,
            timeout: Number(process.env.OPENROUTER_TIMEOUT || 60000),
            models: { text: openRouterModel },
          });
          this.providers.set('openrouter', openrouter);
          this.routingAdvisor = null;
          logger.info('[ProviderRegistry] OpenRouter free-model text provider initialized', { model: openrouter.getDefaultModel() });
        } catch (error) {
          logger.warn('[ProviderRegistry] OpenRouter initialization skipped', {
            message: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }

      // QwenCloud (Alibaba Model Studio, Singapore) — Qwen4-35B-A3B on the new-user
      // FREE quota only. Needs the key AND the owner's confirmation that the console
      // "Free quota only" switch is on, so the platform blocks instead of billing.
      const qwenKey = firstEnv(...QWEN_KEY_ENV);
      if (keyRouteEnabled(process.env.QWEN_CLOUD_ENABLED, qwenKey)) {
        if (process.env.QWEN_FREE_QUOTA_ONLY_CONFIRMED !== 'true') {
          logger.warn('[ProviderRegistry] QwenCloud skipped: turn on "Free quota only" for the model in the QwenCloud console, then set QWEN_FREE_QUOTA_ONLY_CONFIRMED=true');
        } else {
          try {
            const qwen = new QwenCloudProvider();
            await qwen.initialize({
              name: 'qwen-cloud',
              apiKey: qwenKey,
              apiUrl: process.env.QWEN_BASE_URL || process.env.DASHSCOPE_BASE_URL,
              timeout: Number(process.env.QWEN_TIMEOUT || 120000),
              models: { text: process.env.QWEN_MODEL || '' },
            });
            this.providers.set('qwen-cloud', qwen);
            logger.info('[ProviderRegistry] QwenCloud free-quota text provider initialized', { model: qwen.getDefaultModel() });
          } catch (error) {
            logger.warn('[ProviderRegistry] QwenCloud initialization skipped', {
              message: error instanceof Error ? error.message : 'Unknown error',
            });
          }
        }
      }

      // MiniMax M4 — PAID ONLY. Off unless MINIMAX_ALLOW_PAID=true (and a key is set).
      const miniMaxKey = firstEnv(...MINIMAX_KEY_ENV);
      if (process.env.MINIMAX_ALLOW_PAID === 'true' && process.env.MINIMAX_ENABLED !== 'false' && miniMaxKey) {
        try {
          const minimax = new MiniMaxProvider();
          await minimax.initialize({
            name: 'minimax',
            apiKey: miniMaxKey,
            apiUrl: process.env.MINIMAX_BASE_URL,
            timeout: Number(process.env.MINIMAX_TIMEOUT || 180000),
            models: { text: process.env.MINIMAX_MODEL || '' },
          });
          this.providers.set('minimax', minimax);
          logger.warn('[ProviderRegistry] MiniMax PAID text provider enabled (MINIMAX_ALLOW_PAID=true) for website/game builds');
        } catch (error) {
          logger.warn('[ProviderRegistry] MiniMax initialization skipped', {
            message: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      } else if (miniMaxKey) {
        logger.info('[ProviderRegistry] MiniMax skipped: paid-only route, set MINIMAX_ALLOW_PAID=true to use it');
      }

      // Hugging Face Inference Providers router (free monthly credits; 402 → fallback).
      const huggingFaceKey = firstEnv(...HUGGINGFACE_KEY_ENV);
      if (keyRouteEnabled(process.env.HUGGINGFACE_ENABLED, huggingFaceKey)) {
        try {
          const huggingface = new HuggingFaceProvider();
          await huggingface.initialize({
            name: 'huggingface',
            apiKey: huggingFaceKey,
            apiUrl: process.env.HUGGINGFACE_BASE_URL,
            timeout: Number(process.env.HUGGINGFACE_TIMEOUT || 60000),
            models: { text: process.env.HUGGINGFACE_MODEL || '' },
          });
          this.providers.set('huggingface', huggingface);
          logger.info('[ProviderRegistry] Hugging Face text provider initialized', { model: huggingface.getDefaultModel() });
        } catch (error) {
          logger.warn('[ProviderRegistry] Hugging Face initialization skipped', {
            message: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }

      if (process.env.NVIDIA_NIM_ENABLED === 'true') {
        const billingMode = String(process.env.NVIDIA_NIM_BILLING_MODE || 'unknown').toLowerCase();
        // NVIDIA_NIM_ALLOW_PAID is the canonical explicit opt-in. Keep the
        // older *_ALLOW_PAID_USAGE name as a backward-compatible alias.
        const allowPaidUsage =
          process.env.NVIDIA_NIM_ALLOW_PAID === 'true' ||
          process.env.NVIDIA_NIM_ALLOW_PAID_USAGE === 'true';
        const billingAllowed = billingMode === 'free' || (billingMode === 'paid' && allowPaidUsage);

        if (!billingAllowed) {
          logger.warn('[ProviderRegistry] NVIDIA NIM skipped: verify free entitlement before setting billing mode to free; paid usage requires explicit opt-in');
        } else {
          try {
            const nvidia = new NvidiaNimProvider();
            await nvidia.initialize({
              name: 'nvidia-nim',
              apiKey: process.env.NVIDIA_NIM_API_KEY || process.env.NVIDIA_API_KEY,
              apiUrl: process.env.NVIDIA_NIM_BASE_URL || 'https://integrate.api.nvidia.com/v1',
              timeout: Number(process.env.NVIDIA_NIM_TIMEOUT || 120000),
              models: { text: process.env.NVIDIA_NIM_DEFAULT_MODEL || 'openai/gpt-oss-20b' },
            });
            if (await nvidia.validateCredentials()) {
              this.providers.set('nvidia-nim', nvidia);
              logger.info('[ProviderRegistry] NVIDIA NIM provider initialized successfully');
            } else {
              logger.warn('[ProviderRegistry] NVIDIA NIM health check failed; continuing without NVIDIA NIM');
            }
          } catch (error) {
            logger.error('[ProviderRegistry] NVIDIA NIM initialization failed; continuing without NVIDIA NIM', {
              message: error instanceof Error ? error.message : 'Unknown error',
            });
          }
        }
      }


      // Optional OpenAI adapter (text + image). Disabled unless explicitly enabled.
      if (process.env.OPENAI_ENABLED === 'true') {
        try {
          const openai = new OpenAIProvider();
          await openai.initialize({
            name: 'openai', apiKey: process.env.OPENAI_API_KEY,
            apiUrl: process.env.OPENAI_BASE_URL,
            timeout: Number(process.env.OPENAI_TIMEOUT || 120000),
            models: { text: process.env.OPENAI_MODEL || 'gpt-4.1-mini', image: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1' },
          });
          this.providers.set('openai', openai);
          logger.info('[ProviderRegistry] OpenAI adapter initialized');
        } catch (error) {
          logger.warn('[ProviderRegistry] OpenAI initialization skipped', { message: error instanceof Error ? error.message : 'Unknown error' });
        }
      }

      // Optional Stability AI image adapter; usage may incur provider charges.
      if (process.env.STABILITY_ENABLED === 'true') {
        try {
          const stability = new StabilityProvider();
          await stability.initialize({
            name: 'stability', apiKey: process.env.STABILITY_API_KEY,
            apiUrl: process.env.STABILITY_API_URL,
            timeout: Number(process.env.STABILITY_TIMEOUT || 120000),
            models: { image: process.env.STABILITY_IMAGE_MODEL || 'core' },
          });
          this.providers.set('stability', stability);
          logger.info('[ProviderRegistry] Stability AI image adapter initialized');
        } catch (error) {
          logger.warn('[ProviderRegistry] Stability initialization skipped', { message: error instanceof Error ? error.message : 'Unknown error' });
        }
      }

      // Optional Replicate adapter. Model slugs are explicitly configured per capability.
      if (process.env.REPLICATE_ENABLED === 'true') {
        try {
          const replicate = new ReplicateProvider();
          await replicate.initialize({
            name: 'replicate', apiKey: process.env.REPLICATE_API_TOKEN,
            apiUrl: process.env.REPLICATE_API_URL,
            timeout: Number(process.env.REPLICATE_TIMEOUT || 180000),
            models: {
              text: process.env.REPLICATE_TEXT_MODEL || '', image: process.env.REPLICATE_IMAGE_MODEL || '',
              video: process.env.REPLICATE_VIDEO_MODEL || '', audio: process.env.REPLICATE_AUDIO_MODEL || '',
            },
          });
          this.providers.set('replicate', replicate);
          logger.info('[ProviderRegistry] Replicate adapter initialized');
        } catch (error) {
          logger.warn('[ProviderRegistry] Replicate initialization skipped', { message: error instanceof Error ? error.message : 'Unknown error' });
        }
      }

      // OpenCode integrations are separate optional routes; no existing provider is replaced.
      if (process.env.OPENCODE_FREE_ENABLED === 'true') {
        try {
          const provider = new OpenCodeFreeProvider();
          await provider.initialize({
            name: 'opencode-free', timeout: Number(process.env.OPENCODE_FREE_TIMEOUT || 120000),
            models: { text: process.env.OPENCODE_FREE_MODEL || '' },
          });
          if (await provider.validateCredentials()) {
            this.providers.set('opencode-free', provider);
            logger.info('[ProviderRegistry] OpenCode Free local CLI initialized');
          } else {
            logger.warn('[ProviderRegistry] OpenCode Free CLI unavailable; continuing without it');
          }
        } catch (error) {
          logger.warn('[ProviderRegistry] OpenCode Free initialization skipped', {
            message: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }

      // OpenCode Console free models only work inside the OpenCode app (HTTP 403
      // for other clients) and all others are metered, so this route needs an
      // explicit paid opt-in on top of OPENCODE_ZEN_ENABLED.
      if (process.env.OPENCODE_ZEN_ENABLED === 'true' && process.env.OPENCODE_ZEN_ALLOW_PAID !== 'true') {
        logger.warn('[ProviderRegistry] OpenCode Zen skipped: free models are restricted to the OpenCode app and paid usage needs OPENCODE_ZEN_ALLOW_PAID=true');
      } else if (process.env.OPENCODE_ZEN_ENABLED === 'true') {
        try {
          const provider = new OpenCodeZenProvider();
          await provider.initialize({
            name: 'opencode-zen', apiKey: process.env.OPENCODE_ZEN_API_KEY || process.env.OPENCODE_API_KEY,
            apiUrl: process.env.OPENCODE_ZEN_BASE_URL, timeout: Number(process.env.OPENCODE_ZEN_TIMEOUT || 90000),
            models: { text: process.env.OPENCODE_ZEN_MODEL || '' },
          });
          if (await provider.validateCredentials()) {
            this.providers.set('opencode-zen', provider);
            logger.info('[ProviderRegistry] OpenCode Zen initialized');
          } else {
            logger.warn('[ProviderRegistry] OpenCode Zen health check failed; continuing without it');
          }
        } catch (error) {
          logger.warn('[ProviderRegistry] OpenCode Zen initialization skipped', {
            message: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }

      if (process.env.OPENCODE_ACP_ENABLED === 'true') {
        try {
          const provider = new OpenCodeACPProvider();
          await provider.initialize({
            name: 'opencode-acp', timeout: Number(process.env.OPENCODE_ACP_TIMEOUT || 120000),
          });
          if (await provider.validateCredentials()) {
            this.providers.set('opencode-acp', provider);
            logger.info('[ProviderRegistry] OpenCode ACP bridge initialized');
          } else {
            logger.warn('[ProviderRegistry] OpenCode ACP command unavailable; continuing without it');
          }
        } catch (error) {
          logger.warn('[ProviderRegistry] OpenCode ACP initialization skipped', {
            message: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }

      if (this.providers.size === 0) {
        logger.warn('[ProviderRegistry] No providers were successfully initialized');
      }
    } catch (error) {
      logger.error('[ProviderRegistry] Error during provider initialization', error);
      throw error;
    }
  }

  /** Concrete text adapters stay inside the Pool Provider. */
  getAvailableProviders(): IProvider[] {
    const all = Array.from(this.providers.values());
    const textProviders = all.filter((provider) =>
      provider.name !== 'groq' && provider.capabilities.includes('text_generation') && typeof provider.generateText === 'function',
    );
    const nonTextProviders = all.filter((provider) =>
      provider.capabilities.some((capability) => capability !== 'text_generation'),
    );
    // With two or more image routes, image jobs go through the Image Pool
    // (Cloudflare Workers AI first, Pollinations fallback). It is listed first
    // so capability routing selects it ahead of the individual adapters.
    const imageProviders = all.filter((provider) => provider.capabilities.includes('image_generation'));
    const imagePool = imageProviders.length > 1 ? [new ImageProviderPool(imageProviders)] : [];
    // Text-to-speech jobs go through the Speech Pool, which routes Persian to
    // Piper and en/es to Cloudflare Deepgram Aura (when opted in).
    const speechPool = this.getSpeechPool();
    const pools = [...imagePool, ...(speechPool ? [speechPool] : [])];
    return textProviders.length
      ? [...pools, ...nonTextProviders, new ProviderPool(textProviders, all.filter((provider) => provider.name === 'groq'), this.getRoutingAdvisor())]
      : [...pools, ...nonTextProviders];
  }

  /**
   * Text pool for SINA's short in-app guide answers: the configured free chat
   * routes only. Keyless Pollinations is left out unless GUIDE_ALLOW_POLLINATIONS=true
   * (last resort), Groq stays agent-only, and paid / coding-only routes are
   * dropped by the pool's chat order. Undefined when no text model is configured.
   */
  getGuideTextPool(): ProviderPool | undefined {
    const allowPollinations = process.env.GUIDE_ALLOW_POLLINATIONS === 'true';
    const text = Array.from(this.providers.values()).filter((provider) =>
      provider.name !== 'groq' &&
      (allowPollinations || provider.name !== 'pollinations') &&
      !['minimax', 'qwen-cloud', 'opencode-acp', 'ai-horde'].includes(provider.name) &&
      provider.capabilities.includes('text_generation') && typeof provider.generateText === 'function',
    );
    return text.length ? new ProviderPool(text, [], this.getRoutingAdvisor()) : undefined;
  }

  /** Language-routing TTS pool over every provider with text_to_speech, or undefined. */
  getSpeechPool(): SpeechProviderPool | undefined {
    const ttsProviders = Array.from(this.providers.values()).filter((provider) => provider.capabilities.includes('text_to_speech'));
    return ttsProviders.length ? new SpeechProviderPool(ttsProviders) : undefined;
  }

  getPiper(): PiperTTSProvider | undefined {
    const piper = this.providers.get('piper');
    return piper instanceof PiperTTSProvider ? piper : undefined;
  }

  getProvider(name: string): IProvider | undefined {
    return this.providers.get(name.toLowerCase());
  }

  hasProvider(name: string): boolean {
    return this.providers.has(name.toLowerCase());
  }

  register(provider: IProvider): void {
    const key = provider.name.toLowerCase();
    this.providers.set(key, provider);
    if (key === 'openrouter') this.routingAdvisor = null;
    logger.info(`[ProviderRegistry] Registered provider: ${provider.name}`);
  }

  async getStatus(): Promise<Record<string, { initialized: boolean; healthy: boolean }>> {
    const entries = await Promise.all(
      Array.from(this.providers.entries()).map(async ([name, provider]) => {
        try {
          const healthy = await provider.healthCheck();
          return [name, { initialized: true, healthy }] as const;
        } catch (error) {
          logger.warn(`[ProviderRegistry] Health check failed for ${name}`, {
            message: error instanceof Error ? error.message : 'Unknown error',
          });
          return [name, { initialized: true, healthy: false }] as const;
        }
      }),
    );

    const status = Object.fromEntries(entries) as Record<string, { initialized: boolean; healthy: boolean }>;
    const textProviderNames = new Set(
      Array.from(this.providers.values())
        .filter((provider) => provider.name !== 'groq' && provider.capabilities.includes('text_generation') && typeof provider.generateText === 'function')
        .map((provider) => provider.name),
    );
    if (textProviderNames.size) {
      status['provider-pool'] = {
        initialized: true,
        healthy: entries.some(([name, state]) => textProviderNames.has(name) && state.healthy),
      };
    }
    return status;
  }
}

export default new ProviderRegistry();
