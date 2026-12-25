import { randomUUID as uuidv4 } from 'crypto';
import { IJob, JobStatus, JobType, JobPriority, UserPreferences } from '../types';
import { IProvider } from '../providers/interfaces/IProvider';
import { enhanceImageParams } from '../providers/imagePrompt';
import { Router } from '../routing/Router';
import { Job as JobModel } from '../database/models';
import jobQueueProcessor from '../jobs/JobQueueProcessor';
import { dispatchJobWebhook } from '../webhooks/WebhookDispatcher';
import logger from '../utils/logger';
import { AppError, ValidationError } from '../types/errors';
import { GameService, isGameManifest } from '../game/GameService';
import { gameJobCapability, isGameJobType, GameSpec } from '../game/types';
import { buildWebsite } from '../website/WebsiteBuilderService';
import { runWebsiteV2Job } from '../website/v2/runner';
import { isWebsiteV2Input } from '../website/v2/types';
import { UnrealEngine5Adapter } from '../game3d/UnrealEngine5Adapter';
import { isGamePromptInput } from '../game/godot/gamePlan';
import { godotGameBuilderAvailable, promptToGameSpec, runGodotGameEditJob, runGodotGameJob } from '../game/godot/runner';
import { ASSET3D_PROVIDER, parseAsset3DInput, runAsset3DJob } from '../asset3d/jobRunner';
import { beforeJobCreate, refundJob, releaseJobGate } from '../monetization/jobBilling';
import { MOTION_PROVIDER, assertMotionEnabled, isMotionInput, parseMotionInput, runMotionJob } from '../motion/jobRunner';

export interface OrchestratorRequest {
  userId: string;
  jobType: JobType;
  input: Record<string, any>;
  priority?: JobPriority;
  projectId?: string;
  webhookUrl?: string;
  userPreferences?: UserPreferences;
  /** Caller's role (admins bypass the Plus gate when it is enabled). */
  role?: string;
  /** One-time `<adSessionId>.<nonce>` of a verified ad-gate view (video; see monetization/ads/adGate.ts). */
  adGateToken?: string;
}

export interface OrchestratorResponse {
  jobId: string;
  status: JobStatus;
  createdAt: Date;
}

export class Orchestrator {
  private router = new Router();
  private providers = new Map<string, IProvider>();
  private gameService = new GameService(this.router);
  private ue5Adapter = new UnrealEngine5Adapter();

  /**
   * Register an AI provider with the orchestrator
   */
  registerProvider(provider: IProvider): void {
    this.providers.set(provider.name.toLowerCase(), provider);
    logger.info(`[Orchestrator] Registered provider: ${provider.name}`);
  }

  /**
   * Get all available providers
   */
  getAvailableProviders(): IProvider[] {
    return Array.from(this.providers.values());
  }

  /**
   * Get a specific provider by name
   */
  getProvider(name: string): IProvider | undefined {
    return this.providers.get(name.toLowerCase());
  }

  /**
   * Create a new job and enqueue it for processing
   */
  async createJob(request: OrchestratorRequest): Promise<OrchestratorResponse> {
    if (
      !request.userId ||
      !request.jobType ||
      !request.input ||
      !Object.keys(request.input).length
    ) {
      throw new ValidationError(
        'User, job type and input are required',
      );
    }

    const providers = this.getAvailableProviders();
    const isUE5Build = request.jobType === JobType.GAME_3D_BUILD || request.jobType === JobType.GAME_3D_PREVIEW;
    const isLocalWebsiteBuild = request.jobType === JobType.WEBSITE_BUILD;
    const isReusableGameBuild = request.jobType === JobType.GAME_BUILD && isGameManifest(request.input);
    // One-prompt game: built locally by the Godot engine layer when installed
    // (no provider needed); otherwise it falls back to the image scene viewer.
    const isGodotPromptBuild = request.jobType === JobType.GAME_BUILD
      && isGamePromptInput(request.input)
      && await godotGameBuilderAvailable();
    // Prompt-based iteration of a Godot game always needs the engine on this server.
    const isGodotEdit = request.jobType === JobType.GAME_EDIT;
    if (isGodotEdit && !(await godotGameBuilderAvailable())) {
      throw new AppError('GAME_ENGINE_UNAVAILABLE', 'Editing a game needs the Godot engine, which is not installed on this server', 503);
    }
    // 3D assets: the built-in procedural provider is always available (CPU, free);
    // a self-hosted GPU worker is used at execution time when configured.
    const isAsset3D = request.jobType === JobType.ASSET_3D_GENERATION;
    if (isAsset3D) request.input = parseAsset3DInput(request.input);
    // Motion graphics (animation_generation + mode "motion_graphics"): rendered
    // locally by HyperFrames; off unless MOTION_GRAPHICS_ENABLED=true.
    const isMotion = request.jobType === JobType.ANIMATION_GENERATION && isMotionInput(request.input);
    if (isMotion) {
      assertMotionEnabled();
      request.input = parseMotionInput(request.input);
    }
    const isLocalBuild = isLocalWebsiteBuild || isReusableGameBuild || isGodotPromptBuild || isGodotEdit || isAsset3D || isMotion;
    if (isUE5Build && !this.ue5Adapter.isConfigured()) {
      throw new AppError(
        'UE5_WORKER_NOT_CONFIGURED',
        'The self-hosted Unreal Engine 5 worker must be configured before creating a 3D build job.',
        503,
      );
    }
    if (!providers.length && !isLocalBuild && !isUE5Build) {
      throw new AppError(
        'NO_PROVIDERS',
        'No AI providers are currently available',
        503,
      );
    }

    // Legacy website builds use the deterministic local template engine. v2
    // (prompt) builds route text generation at execution time and fall back to
    // the template engine when no text provider exists, so neither requires a
    // provider at creation time.
    const routingCapability = request.jobType === JobType.TEXT_GENERATION
      ? 'text_generation'
      : gameJobCapability(request.jobType);
    const providerName = isAsset3D
      ? ASSET3D_PROVIDER
      : isMotion
      ? MOTION_PROVIDER
      : isUE5Build
      ? 'unreal-engine-5-worker'
      : isLocalWebsiteBuild
        ? (isWebsiteV2Input(request.input) ? 'website-builder-v2' : 'local-website-builder')
        : isReusableGameBuild
          ? 'manifest-game-builder'
          : isGodotPromptBuild || isGodotEdit
            ? 'godot4-engine'
            : (await this.router.route(routingCapability, providers, {
              jobType: request.jobType,
              capabilities: [routingCapability as any],
              userPreferences: request.userPreferences,
            })).providerName;

    // Plus gate + credit charge (both off by default). The charge is keyed by
    // the job id, so it is refunded below if the job never gets queued.
    const jobId = uuidv4();
    const billing = await beforeJobCreate({
      userId: request.userId,
      jobType: request.jobType,
      jobId,
      role: request.role,
      input: request.input,
      adGateToken: request.adGateToken,
    });

    let job;
    try {
      job = await JobModel.create({
      _id: jobId,
      userId: request.userId,
      type: request.jobType,
      status: JobStatus.QUEUED,
      priority: request.priority || JobPriority.NORMAL,
      input: request.input,
      metadata: {
        requestedAt: new Date(),
        retryCount: 0,
        maxRetries: 3,
        provider: providerName,
        projectId: request.projectId,
      },
      webhookUrl: request.webhookUrl,
      });
    } catch (error) {
      if (billing.charged) await refundJob(jobId, 'job_create_failed');
      await releaseJobGate(billing, jobId);
      throw error;
    }

    logger.info(
      `[Orchestrator] Job created: ${job.id} (type: ${request.jobType}, provider: ${providerName})`,
    );

    // Enqueue job to Bull queue for async processing
    try {
      await jobQueueProcessor.enqueueJob(
        job.id as string,
        request.userId,
        request.jobType,
      );
      logger.info(`[Orchestrator] Job ${job.id} submitted for processing`);
    } catch (error) {
      logger.error(
        `[Orchestrator] Failed to enqueue job ${job.id} to Bull queue`,
        error,
      );
      // Update job status to failed if queue enqueue fails
      job.status = JobStatus.FAILED;
      job.error = {
        code: 'QUEUE_ENQUEUE_FAILED',
        message: error instanceof Error ? error.message : 'Failed to enqueue job',
      };
      await job.save();
      if (billing.charged) await refundJob(job.id as string, 'queue_enqueue_failed');
      await releaseJobGate(billing, jobId);
      throw new AppError(
        'QUEUE_ENQUEUE_FAILED',
        'Failed to queue job for processing',
        503,
      );
    }

    return {
      jobId: job.id as string,
      status: job.status as JobStatus,
      createdAt: job.createdAt,
    };
  }

  /**
   * Execute a job asynchronously
   */
  async executeJob(jobId: string): Promise<void> {
    const job = await JobModel.findById(jobId);
    if (!job) {
      throw new AppError('JOB_NOT_FOUND', 'Job not found', 404);
    }

    // Skip jobs that already reached a terminal state. A duplicate queue
    // delivery (Redis reconnect after an in-process fallback) must not rerun
    // a completed or failed job.
    if (
      [JobStatus.COMPLETED, JobStatus.FAILED, JobStatus.CANCELLED].includes(
        job.status as JobStatus,
      )
    ) {
      logger.info(
        `[Orchestrator] Skipping job ${jobId} in terminal status ${job.status}`,
      );
      return;
    }

    try {
      const isUE5Preview = job.type === JobType.GAME_3D_PREVIEW;
      const isUE5Build = job.type === JobType.GAME_3D_BUILD;
      const isUE5Job = isUE5Preview || isUE5Build;
      const isLocalWebsiteBuild = job.type === JobType.WEBSITE_BUILD;
      const isReusableGameBuild = job.type === JobType.GAME_BUILD && isGameManifest(job.input);
      const isGamePromptBuild = job.type === JobType.GAME_BUILD && isGamePromptInput(job.input);
      const isGodotJob = String(job.metadata?.provider || '') === 'godot4-engine';
      const isAsset3DJob = job.type === JobType.ASSET_3D_GENERATION;
      const isMotionJob = job.type === JobType.ANIMATION_GENERATION && isMotionInput(job.input);
      const isLocalBuild = isLocalWebsiteBuild || isReusableGameBuild || isGodotJob || isAsset3DJob || isMotionJob;
      const providerName = String(job.metadata?.provider || '').toLowerCase();
      const provider = this.providers.get(providerName);
      if (!provider && !isLocalBuild && !isUE5Job) {
        throw new AppError('PROVIDER_NOT_FOUND', 'Provider not found', 503);
      }
      // Update job status to processing
      job.status = JobStatus.PROCESSING;
      job.progress = { percentage: 10, stage: 'started' };
      job.metadata.startedAt = new Date();
      await job.save();
      logger.info(`[Orchestrator] Processing job: ${jobId}`);

      // Provider-backed jobs retain provider validation. Local website builds
      // and manifest-only game builds validate through their own domain paths.
      if (provider && !isUE5Job && !isGamePromptBuild) {
        const validation = await provider.validateInput(job.type, job.input);
        if (!validation.valid) {
          throw new ValidationError(
            `Invalid input for ${job.type}`,
            { errors: validation.errors },
          );
        }
      }

      job.progress = { percentage: 20, stage: 'validated' };
      await job.save();

      // Execute task based on job type
      let output: any;
      if (isMotionJob) {
        output = await runMotionJob({
          jobId,
          userId: job.userId,
          input: job.input,
          providers: this.getAvailableProviders(),
          report: async (percentage: number, stage: string) => {
            const current = await JobModel.findById(jobId);
            if (current && current.status === JobStatus.CANCELLED) {
              throw new AppError('JOB_CANCELLED', 'Job was cancelled', 409);
            }
            job.progress = { percentage, stage };
            await job.save();
          },
        });
      } else if (isAsset3DJob) {
        output = await runAsset3DJob({
          jobId,
          userId: job.userId,
          input: job.input,
          providers: this.getAvailableProviders(),
          report: async (percentage: number, stage: string) => {
            const current = await JobModel.findById(jobId);
            if (current && current.status === JobStatus.CANCELLED) {
              throw new AppError('JOB_CANCELLED', 'Job was cancelled', 409);
            }
            job.progress = { percentage, stage };
            await job.save();
          },
        });
      } else if (isLocalWebsiteBuild && isWebsiteV2Input(job.input)) {
        const report = async (percentage: number, stage: string, details?: Record<string, unknown>) => {
          const current = await JobModel.findById(jobId);
          if (current && current.status === JobStatus.CANCELLED) {
            throw new AppError('JOB_CANCELLED', 'Job was cancelled', 409);
          }
          job.progress = { percentage, stage, ...(details ? { details } : {}) };
          await job.save();
        };
        output = await runWebsiteV2Job({
          jobId,
          userId: job.userId,
          input: job.input,
          providers: this.getAvailableProviders(),
          router: this.router,
          report,
          loadJob: (id: string) => JobModel.findById(id),
        });
      } else if (isLocalWebsiteBuild) {
        job.progress = { percentage: 35, stage: 'building_website' };
        await job.save();
        output = buildWebsite(job.input);
      } else if (isUE5Job) {
        job.progress = {
          percentage: 30,
          stage: isUE5Preview ? 'building_blender_room_preview' : 'building_unreal_engine_5_project',
        };
        await job.save();
        const build = isUE5Preview
          ? await this.ue5Adapter.preview(job.input as any)
          : await this.ue5Adapter.build(job.input as any);
        output = {
          id: build.buildId,
          url: build.artifactUrl || '',
          format: build.format || (isUE5Preview ? 'image/png' : 'application/zip'),
          size: build.size || 0,
          metadata: {
            engine: 'unreal_engine_5',
            engineMajorVersion: 5,
            buildId: build.buildId,
            workerStatus: build.status,
            stage: isUE5Preview ? 'blender_preview' : 'ue5_project',
            ...(build.metadata || {}),
          },
        };
      } else if (job.type === JobType.GAME_EDIT) {
        const report = async (percentage: number, stage: string) => {
          const current = await JobModel.findById(jobId);
          if (current && current.status === JobStatus.CANCELLED) {
            throw new AppError('JOB_CANCELLED', 'Job was cancelled', 409);
          }
          job.progress = { percentage, stage };
          await job.save();
        };
        output = await runGodotGameEditJob({
          jobId,
          userId: job.userId,
          input: job.input,
          providers: this.getAvailableProviders(),
          router: this.router,
          report,
          loadJob: async (id: string) => (await JobModel.findById(id)) as any,
        });
      } else if (isGameJobType(job.type)) {
        job.progress = { percentage: 10, stage: 'validating_game_spec' };
        await job.save();

        const report = async (percentage: number, stage: string) => {
          // Cancellation is checked at each stage boundary so a cancel during a
          // long multi-scene run stops before the next provider call instead of
          // being ignored until the whole pipeline finishes.
          const current = await JobModel.findById(jobId);
          if (current && current.status === JobStatus.CANCELLED) {
            throw new AppError('JOB_CANCELLED', 'Job was cancelled', 409);
          }
          job.progress = { percentage, stage };
          await job.save();
        };

        if (isGamePromptBuild && await godotGameBuilderAvailable()) {
          // One prompt -> Godot 4 project -> headless self-test -> web export.
          output = await runGodotGameJob({
            jobId,
            userId: job.userId,
            input: job.input,
            providers: this.getAvailableProviders(),
            router: this.router,
            report,
          });
        } else if (isGamePromptBuild) {
          // Godot is not installed here: keep the existing scene-viewer builder.
          const build = await this.gameService.buildGame(
            promptToGameSpec(job.input as { prompt: string }),
            this.getAvailableProviders(),
            report,
          );
          output = {
            id: jobId,
            url: build.dataUrl,
            format: 'text/html',
            size: build.size,
            metadata: {
              manifest: build.manifest,
              playableGame: build.playableGame,
              artifact: {
                filename: build.filename,
                format: 'text/html',
                runtime: 'html5',
                navigation: 'click-through',
                sceneCount: build.manifest.scenes.length,
              },
              engine: 'scene-viewer',
              fallback: true,
              fallbackReason: 'The Godot engine is not installed on this server, so the scene-viewer game builder was used.',
            },
          };
        } else if (job.type === JobType.GAME_BUILD) {
          // Build only the neutral, non-interactive scene viewer from a spec
          // or a manifest produced by an earlier game_creation job.
          const build = await this.gameService.buildGame(
            job.input as unknown as GameSpec,
            this.getAvailableProviders(),
            report,
          );

          output = {
            id: jobId,
            url: build.dataUrl,
            format: 'text/html',
            size: build.size,
            metadata: {
              manifest: build.manifest,
              playableGame: build.playableGame,
              artifact: {
                filename: build.filename,
                format: 'text/html',
                runtime: 'html5',
                navigation: 'click-through',
                sceneCount: build.manifest.scenes.length,
              },
            },
          };
        } else {
          const manifest = await this.gameService.createGame(
            job.input as unknown as GameSpec,
            this.getAvailableProviders(),
            report,
          );
          output = {
            id: jobId,
            url: manifest.assets[0]?.url || '',
            format: 'application/json',
            size: 0,
            metadata: { manifest },
          };
        }
      } else {
        if (!provider) throw new AppError('PROVIDER_NOT_FOUND', 'Provider not found', 503);
        switch (job.type) {
        case JobType.IMAGE_GENERATION:
          job.progress = { percentage: 30, stage: 'generating_image' };
          await job.save();
          // Image Studio jobs get style / quality cues (enhanceImageParams keeps the user's words first).
          {
            const imageParams = enhanceImageParams(job.input as any);
            output = await provider.generateImage(imageParams);
            if (imageParams.promptEnhancement && output) {
              output.metadata = { ...(output.metadata || {}), promptEnhancement: imageParams.promptEnhancement };
            }
          }
          break;

        case JobType.VIDEO_GENERATION:
          job.progress = { percentage: 30, stage: 'generating_video' };
          await job.save();
          output = await provider.generateVideo(job.input as any);
          break;

        case JobType.AUDIO_GENERATION:
          job.progress = { percentage: 30, stage: 'generating_audio' };
          await job.save();
          output = await provider.generateAudio(job.input as any);
          break;

        case JobType.TEXT_GENERATION:
          if (!provider.generateText) {
            throw new AppError('CAPABILITY_NOT_SUPPORTED', 'Selected provider does not support text generation', 400);
          }
          job.progress = { percentage: 30, stage: 'generating_text' };
          await job.save();
          {
            // Plain text jobs (chat) always use the default route; the coding
            // route is chosen only by the website / game builders themselves.
            const { taskType: _ignoredTaskType, ...textInput } = (job.input || {}) as any;
            output = await provider.generateText(textInput);
          }
          break;

        case JobType.TEXT_TO_SPEECH:
          job.progress = { percentage: 30, stage: 'synthesizing_speech' };
          await job.save();
          output = await provider.synthesizeSpeech(job.input as any);
          break;

        default:
          throw new Error(`Unsupported job type: ${job.type}`);
        }
      }

      // Update job with result
      job.status = JobStatus.COMPLETED;
      job.progress = { percentage: 100, stage: 'completed' };
      job.output = output;
      // v2 website source files live only on job.output (not duplicated in result).
      const resultMetadata = output.metadata && output.metadata.files && ['website-builder-v2', 'godot4'].includes(output.metadata.engine)
        ? (({ files: _files, ...rest }) => rest)(output.metadata)
        : output.metadata;
      job.result = {
        contentUrl: output.url,
        format: output.format,
        size: output.size || 0,
        duration: output.duration,
        metadata: resultMetadata,
      };
      job.metadata.completedAt = new Date();
      job.metadata.executionTime =
        job.metadata.completedAt.getTime() -
        (job.metadata.startedAt?.getTime() || 0);

      await job.save();
      logger.info(
        `[Orchestrator] Job completed: ${jobId} (execution time: ${job.metadata.executionTime}ms)`,
      );
      await dispatchJobWebhook(job, 'job.completed');
    } catch (error) {
      // A cancellation is not a failure: never retry it, and never overwrite
      // the cancelled status with a failure or a re-queue.
      if ((error as any)?.code === 'JOB_CANCELLED') {
        logger.info(`[Orchestrator] Job cancelled during execution: ${jobId}`);
        const current = await JobModel.findById(jobId);
        if (current && current.status !== JobStatus.CANCELLED) {
          current.status = JobStatus.CANCELLED;
          current.metadata.cancelledAt = new Date();
          await current.save();
        }
        await refundJob(jobId, 'job_cancelled');
        await dispatchJobWebhook(current || job, 'job.cancelled');
        return;
      }

      // Handle execution error with retry logic. Errors that declare
      // retryable=false (e.g. an honest website build failure after its own
      // repair loop) fail immediately instead of re-running the pipeline.
      const nonRetryable = (error as any)?.retryable === false;
      const shouldRetry =
        !nonRetryable &&
        (job.metadata.retryCount || 0) <
        (job.metadata.maxRetries || 3);

      job.metadata.retryCount = (job.metadata.retryCount || 0) + 1;
      job.error = {
        code: nonRetryable && (error as any)?.code ? String((error as any).code) : 'EXECUTION_ERROR',
        message: error instanceof Error ? error.message : 'Unknown error',
        ...(nonRetryable && (error as any)?.details ? { details: (error as any).details } : {}),
        stack: error instanceof Error ? error.stack : undefined,
      };

      if (shouldRetry) {
        // Re-enqueue job to Bull queue for retry
        try {
          job.status = JobStatus.QUEUED;
          await job.save();
          
          await jobQueueProcessor.enqueueJob(jobId, job.userId, job.type);
          logger.info(
            `[Orchestrator] Job re-enqueued for retry (${job.metadata.retryCount}/${job.metadata.maxRetries}): ${jobId}`,
          );
        } catch (queueError) {
          logger.error(
            `[Orchestrator] Failed to re-enqueue job ${jobId} for retry`,
            queueError,
          );
          job.status = JobStatus.FAILED;
          await job.save();
          await refundJob(jobId, 'job_failed');
        }
      } else {
        // Max retries exceeded
        job.status = JobStatus.FAILED;
        await job.save();
        await refundJob(jobId, 'job_failed');
        await dispatchJobWebhook(job, 'job.failed');
        logger.error(
          `[Orchestrator] Job execution failed after ${job.metadata.retryCount} retries: ${jobId}`,
          error,
        );
      }
    }
  }

  /**
   * Get job status
   */
  async getJobStatus(jobId: string): Promise<IJob> {
    const job = await JobModel.findById(jobId);
    if (!job) {
      throw new AppError('JOB_NOT_FOUND', 'Job not found', 404);
    }
    return job as IJob;
  }

  /**
   * Cancel a job
   */
  async cancelJob(jobId: string): Promise<void> {
    const job = await JobModel.findById(jobId);
    if (!job) {
      throw new AppError('JOB_NOT_FOUND', 'Job not found', 404);
    }

    if (
      [JobStatus.COMPLETED, JobStatus.FAILED, JobStatus.CANCELLED].includes(
        job.status as JobStatus,
      )
    ) {
      throw new AppError(
        'INVALID_JOB_STATE',
        `Cannot cancel job in status: ${job.status}`,
        400,
      );
    }

    // Remove the job from the queue so it cannot start after cancellation.
    await jobQueueProcessor.removeJob(jobId);
    job.status = JobStatus.CANCELLED;
    job.metadata.completedAt = new Date();
    await job.save();
    await refundJob(jobId, 'job_cancelled');
    await dispatchJobWebhook(job, 'job.cancelled');

    logger.info(`[Orchestrator] Job cancelled: ${jobId}`);
  }
}

export default new Orchestrator();
