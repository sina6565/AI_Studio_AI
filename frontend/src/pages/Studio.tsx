import React, { useEffect, useState } from 'react';
import { useSearchParams, Link as RouterLink } from 'react-router-dom';
import {
  Grid,
  Paper,
  TextField,
  Button,
  Typography,
  ToggleButton,
  ToggleButtonGroup,
  Alert,
  Card,
  CardMedia,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import type { Project } from '../types';
import CinematicSection from '../components/cinematic/sections/CinematicSection';
import CineLoader from '../components/cinematic/sections/CineLoader';

type ContentType = 'image' | 'video' | 'audio' | 'speech' | 'game';

interface SceneDraft {
  name: string;
  description: string;
}

const MAX_SCENES = 12;

/** A genre the one-prompt Godot builder can make (GET /v1/game/genres, from the backend genre registry). */
export interface EngineGenre {
  id: string;
  label: { en: string; fa: string };
  summary: { en: string; fa: string };
}

const Studio: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isFa = (i18n.language || 'en').startsWith('fa');
  const [contentType, setContentType] = useState<ContentType>('image');
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  // Game creation state
  const [gameTitle, setGameTitle] = useState('');
  const [gameDescription, setGameDescription] = useState('');
  const [genre, setGenre] = useState('');
  const [artStyle, setArtStyle] = useState('');
  const [scenes, setScenes] = useState<SceneDraft[]>([{ name: '', description: '' }]);
  const [gameMode, setGameMode] = useState<'create' | 'build' | 'engine'>('create');
  const [engineGenres, setEngineGenres] = useState<EngineGenre[]>([]);
  const [engineGenre, setEngineGenre] = useState('auto');
  const [availableProjects, setAvailableProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [queuedJobId, setQueuedJobId] = useState<string | null>(null);
  const [generationStatus, setGenerationStatus] = useState<string | null>(null);

  // Genres for the one-prompt engine builder (loaded once, when that mode opens).
  useEffect(() => {
    if (gameMode !== 'engine' || engineGenres.length) return;
    let cancelled = false;
    apiClient.getGameGenres()
      .then((res) => { if (!cancelled && Array.isArray(res?.data?.genres)) setEngineGenres(res.data.genres); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [gameMode, engineGenres.length]);

  // Deep-link from the cinematic landing page: /studio?prompt=...&type=...
  const [searchParams] = useSearchParams();
  useEffect(() => {
    const typeParam = searchParams.get('type');
    const promptParam = searchParams.get('prompt');
    if (typeParam && ['image', 'video', 'audio', 'speech', 'game'].includes(typeParam)) {
      setContentType(typeParam as ContentType);
    }
    if (promptParam) {
      setPrompt(promptParam);
      if (typeParam === 'game') setGameDescription(promptParam);
    }
  }, [searchParams]);

  useEffect(() => {
    if (contentType !== 'game') return;
    let active = true;
    void apiClient.listProjects()
      .then((response) => {
        if (active && response.success && response.data) {
          setAvailableProjects(response.data);
        }
      })
      .catch(() => {
        if (active) setAvailableProjects([]);
      });
    return () => {
      active = false;
    };
  }, [contentType]);

  const updateScene = (index: number, patch: Partial<SceneDraft>) => {
    setScenes((current) =>
      current.map((scene, i) => (i === index ? { ...scene, ...patch } : scene)),
    );
  };

  const addScene = () => {
    if (scenes.length >= MAX_SCENES) {
      return;
    }
    setScenes((current) => [...current, { name: '', description: '' }]);
  };

  const removeScene = (index: number) => {
    setScenes((current) => current.filter((_, i) => i !== index));
  };

  const validateGame = (): string | null => {
    if (gameMode === 'engine') return gameDescription.trim().length >= 3 ? null : t('creation.gameDescriptionRequired');
    if (!gameTitle.trim()) return t('creation.gameTitleRequired');
    if (!gameDescription.trim()) return t('creation.gameDescriptionRequired');
    if (scenes.length === 0) return t('creation.sceneRequired');
    for (let i = 0; i < scenes.length; i += 1) {
      if (!scenes[i].name.trim()) return `${t('creation.sceneName')} ${i + 1}: ${t('creation.sceneNameRequired')}`;
      if (!scenes[i].description.trim()) {
        return `${t('creation.sceneDescription')} ${i + 1}: ${t('creation.sceneDescriptionRequired')}`;
      }
    }
    return null;
  };

  const handleGenerateGame = async () => {
    setError(null);
    setSuccess(null);
    setQueuedJobId(null);

    const validationError = validateGame();
    if (validationError) {
      setError(validationError);
      return;
    }

    setLoading(true);
    try {
      const res = gameMode === 'engine'
        ? await apiClient.createGodotGameJob(gameDescription.trim(), selectedProjectId || undefined, engineGenre)
        : await apiClient.createGameJob(
        {
          title: gameTitle.trim(),
          description: gameDescription.trim(),
          genre: genre.trim() || undefined,
          artStyle: artStyle.trim() || undefined,
          scenes: scenes.map((scene) => ({
            name: scene.name.trim(),
            description: scene.description.trim(),
          })),
        },
        gameMode === 'build' ? 'build' : 'create',
        selectedProjectId || undefined,
      );

      if (res?.success && res.data) {
        setQueuedJobId(res.data.jobId);
        setSuccess(
          t(gameMode === 'engine' ? 'creation.gameEngineQueued' : gameMode === 'build' ? 'creation.gameBuildQueued' : 'creation.gameQueued'),
        );
      } else {
        setError(t('creation.gameQueuedFailed'));
      }
    } catch (err: any) {
      setError(
        err.response?.data?.error?.message ||
          err.response?.data?.message ||
          t('creation.gameQueuedFailed'),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGenerate = async () => {
    setError(null);
    setSuccess(null);

    if (contentType === 'game') {
      await handleGenerateGame();
      return;
    }

    if (!prompt.trim()) {
      setError(t('studio.promptRequired'));
      return;
    }

    const jobTypes: Record<Exclude<ContentType, 'game'>, string> = {
      image: 'image_generation',
      video: 'video_generation',
      audio: 'audio_generation',
      speech: 'text_to_speech',
    };
    const input = contentType === 'speech'
      ? { text: prompt.trim(), language: 'en' }
      : contentType === 'image'
        ? { prompt: prompt.trim(), size: '1024x1024', quality: 'standard' }
        : contentType === 'video'
          ? { prompt: prompt.trim(), duration: 10, fps: 24 }
          : { prompt: prompt.trim(), duration: 30 };

    setLoading(true);
    setResult(null);
    setGenerationStatus('submitting');

    try {
      const created = await apiClient.createJob({
        type: jobTypes[contentType as Exclude<ContentType, 'game'>],
        input,
      });
      const createdJob = created.data as (typeof created.data & { jobId?: string }) | undefined;
      const jobId = createdJob?.jobId || createdJob?.id;
      if (!created.success || !jobId) {
        throw new Error(created.error?.message || t('studio.jobCreateFailed'));
      }

      const deadline = Date.now() + 5 * 60 * 1000;
      let completedJob: import('../types').Job | null = null;
      setGenerationStatus('queued');

      while (Date.now() < deadline) {
        await new Promise((resolve) => window.setTimeout(resolve, 2000));
        const polled = await apiClient.getJobStatus(jobId);
        if (!polled.success || !polled.data) {
          throw new Error(polled.error?.message || t('studio.statusCheckFailed'));
        }

        const job = polled.data;
        setGenerationStatus(job.status);
        if (job.status === 'completed') {
          completedJob = job;
          break;
        }
        if (job.status === 'failed' || job.status === 'cancelled') {
          throw new Error(job.error?.message || t('studio.jobEnded', { status: t(`job.${job.status}`, { defaultValue: job.status }) }));
        }
      }

      if (!completedJob) {
        throw new Error(t('studio.timeout'));
      }

      const output = completedJob.output || {};
      const metadata = completedJob.result?.metadata || output.metadata || {};
      const mediaUrl = completedJob.result?.contentUrl
        || output.url
        || output.contentUrl
        || metadata.image_url
        || metadata.video_url
        || metadata.audio_url;

      if (!mediaUrl) {
        throw new Error(t('studio.noMediaUrl'));
      }

      setResult({
        ...metadata,
        image_url: contentType === 'image' ? mediaUrl : undefined,
        video_url: contentType === 'video' ? mediaUrl : undefined,
        audio_url: contentType === 'audio' || contentType === 'speech' ? mediaUrl : undefined,
        contentUrl: mediaUrl,
        format: completedJob.result?.format || output.format,
      });
      setSuccess(t('studio.success'));
      setPrompt('');
    } catch (err: any) {
      setGenerationStatus(null);
      setError(
        err.response?.data?.error?.message || err.message || t('studio.failed'),
      );
    } finally {
      setLoading(false);
    }
  };

  const isGame = contentType === 'game';
  const canSubmit = isGame
    ? Boolean((gameMode === 'engine' || gameTitle.trim()) && gameDescription.trim())
    : Boolean(prompt.trim());

  return (
    <CinematicSection
      section={isGame ? 'game' : 'studio'}
      title={isGame ? t('cine.worlds.game.title') : t('pages.studio')}
      lead={isGame ? t('cineUi.studio.gameLead') : t('cineUi.studio.lead')}
    >
      <Grid container spacing={3}>
        <Grid item xs={12} md={isGame ? 12 : 6}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h6" gutterBottom>
              {t('creation.selectType')}
            </Typography>
            <div style={{ marginBottom: 24 }}>
              <ToggleButtonGroup
                value={contentType}
                exclusive
                onChange={(_, v) => v && setContentType(v)}
                fullWidth
              >
                <ToggleButton value="image">{t('creation.image')}</ToggleButton>
                <ToggleButton value="video">{t('creation.video')}</ToggleButton>
                <ToggleButton value="audio">{t('creation.audio')}</ToggleButton>
                <ToggleButton value="speech">{t('studio.tts')}</ToggleButton>
                <ToggleButton value="game">{t('creation.game')}</ToggleButton>
              </ToggleButtonGroup>
            </div>

            {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
            {success && <Alert severity="success" sx={{ mb: 2 }}>{success}</Alert>}
            {generationStatus && (
              <Alert severity="info" sx={{ mb: 2 }}>
                {t('studio.jobStatus')}: <strong>{generationStatus === 'submitting' ? t('studio.submitting') : t(`job.${generationStatus}`, { defaultValue: generationStatus })}</strong>
              </Alert>
            )}
            {queuedJobId && (
              <Alert severity="info" sx={{ mb: 2 }}>
                {t('creation.jobId')}: <strong>{queuedJobId}</strong>.{' '}
                {t('creation.viewJobs')}
              </Alert>
            )}

            {isGame ? (
              <Stack spacing={2}>
                <ToggleButtonGroup
                  value={gameMode}
                  exclusive
                  onChange={(_event, value) => value && setGameMode(value)}
                  size="small"
                  disabled={loading}
                >
                  <ToggleButton value="create">{t('creation.gameModeCreate')}</ToggleButton>
                  <ToggleButton value="build">{t('creation.gameModeBuild')}</ToggleButton>
                  <ToggleButton value="engine">{t('creation.gameModeEngine')}</ToggleButton>
                </ToggleButtonGroup>
                <Typography variant="caption" color="text.secondary">
                  {t(gameMode === 'engine' ? 'creation.gameModeEngineHint' : gameMode === 'build' ? 'creation.gameModeBuildHint' : 'creation.gameModeCreateHint')}
                </Typography>
                {gameMode === 'engine' ? (
                  <>
                  <TextField
                    label={t('creation.gameEnginePrompt')}
                    placeholder={t('creation.gameEnginePlaceholder')}
                    value={gameDescription}
                    onChange={(e) => setGameDescription(e.target.value)}
                    multiline
                    rows={4}
                    fullWidth
                    disabled={loading}
                    inputProps={{ maxLength: 2000 }}
                  />
                  <FormControl fullWidth disabled={loading}>
                    <InputLabel id="engine-genre-label">{t('creation.gameEngineGenre')}</InputLabel>
                    <Select
                      labelId="engine-genre-label"
                      value={engineGenre}
                      label={t('creation.gameEngineGenre')}
                      onChange={(event) => setEngineGenre(event.target.value)}
                      inputProps={{ 'data-testid': 'engine-genre' }}
                    >
                      <MenuItem value="auto">{t('creation.gameEngineGenreAuto')}</MenuItem>
                      {engineGenres.map((g) => (
                        <MenuItem key={g.id} value={g.id} title={isFa ? g.summary.fa : g.summary.en}>
                          {isFa ? g.label.fa : g.label.en}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  </>
                ) : (
                <>
                <Button component={RouterLink} to="/studio/3d" variant="outlined" color="secondary" fullWidth>
                  {t('creation.open3DBuilder')}
                </Button>
                <Typography variant="caption" color="text.secondary">
                  {t('creation.gameModeCreateHint')}
                </Typography>
                <TextField
                  label={t('creation.gameTitle')}
                  value={gameTitle}
                  onChange={(e) => setGameTitle(e.target.value)}
                  fullWidth
                  disabled={loading}
                  inputProps={{ maxLength: 120 }}
                />
                <TextField
                  label={t('creation.gameDescription')}
                  value={gameDescription}
                  onChange={(e) => setGameDescription(e.target.value)}
                  multiline
                  rows={3}
                  fullWidth
                  disabled={loading}
                  inputProps={{ maxLength: 4000 }}
                />
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <TextField
                    label={t('creation.genre')}
                    value={genre}
                    onChange={(e) => setGenre(e.target.value)}
                    fullWidth
                    disabled={loading}
                    inputProps={{ maxLength: 60 }}
                  />
                  <TextField
                    label={t('creation.artStyle')}
                    value={artStyle}
                    onChange={(e) => setArtStyle(e.target.value)}
                    fullWidth
                    disabled={loading}
                    inputProps={{ maxLength: 200 }}
                  />
                </Stack>
                <FormControl fullWidth disabled={loading}>
                  <InputLabel id="game-project-label">{t('creation.attachProject')}</InputLabel>
                  <Select
                    labelId="game-project-label"
                    value={selectedProjectId}
                    label={t('creation.attachProject')}
                    onChange={(event) => setSelectedProjectId(event.target.value)}
                  >
                    <MenuItem value=""><em>{t('creation.noProject')}</em></MenuItem>
                    {availableProjects.map((project) => {
                      const projectId = project.id || project._id;
                      return projectId ? (
                        <MenuItem key={projectId} value={projectId}>{project.name}</MenuItem>
                      ) : null;
                    })}
                  </Select>
                </FormControl>

                <Typography variant="h6">
                  {t('creation.scenes')} ({scenes.length}/{MAX_SCENES})
                </Typography>

                {scenes.map((scene, index) => (
                  <Paper key={index} variant="outlined" sx={{ p: 2 }}>
                    <Stack spacing={2}>
                      <TextField
                        label={`${t('creation.sceneName')} ${index + 1}`}
                        value={scene.name}
                        onChange={(e) => updateScene(index, { name: e.target.value })}
                        fullWidth
                        disabled={loading}
                        inputProps={{ maxLength: 120 }}
                      />
                      <TextField
                        label={`${t('creation.sceneDescription')} ${index + 1}`}
                        value={scene.description}
                        onChange={(e) =>
                          updateScene(index, { description: e.target.value })
                        }
                        multiline
                        rows={2}
                        fullWidth
                        disabled={loading}
                        inputProps={{ maxLength: 2000 }}
                      />
                      {scenes.length > 1 && (
                        <div>
                          <Button
                            size="small"
                            color="error"
                            onClick={() => removeScene(index)}
                            disabled={loading}
                          >
                            {t('creation.removeScene')}
                          </Button>
                        </div>
                      )}
                    </Stack>
                  </Paper>
                ))}

                <div>
                  <Button onClick={addScene} disabled={loading || scenes.length >= MAX_SCENES}>
                    {t('creation.addScene')}
                  </Button>
                </div>
                </>
                )}
              </Stack>
            ) : (
              <TextField
                label={t('creation.describe')}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                multiline
                rows={4}
                fullWidth
                disabled={loading}
                sx={{ mb: 2 }}
              />
            )}

            <Button data-guest-action
              variant="contained"
              fullWidth
              size="large"
              sx={{ mt: 2 }}
              onClick={handleGenerate}
              disabled={loading || !canSubmit}
            >
              {loading ? t('common.loading') : t('creation.generate')}
            </Button>

            {loading && <div style={{ marginTop: 16 }}><CineLoader variant="inline" section={isGame ? 'game' : 'studio'} label={t('cineUi.studio.working')} /></div>}
          </Paper>
        </Grid>

        {result && !isGame && (
          <Grid item xs={12} md={6}>
            <Paper sx={{ p: 3 }}>
              <Typography variant="h6" gutterBottom>
                {t('studio.result')}
              </Typography>
              {contentType === 'image' && result.image_url && (
                <Card>
                  <CardMedia component="img" image={result.image_url} alt={t('studio.generatedAlt')} />
                </Card>
              )}
              {contentType === 'video' && result.video_url && (
                <video width="100%" controls>
                  <source src={result.video_url} />
                </video>
              )}
              {(contentType === 'audio' || contentType === 'speech') && (
                <audio controls style={{ width: '100%' }}>
                  <source src={result.audio_url || result.video_url} />
                </audio>
              )}
              <Button variant="outlined" fullWidth sx={{ mt: 2 }}>
                {t('common.save')}
              </Button>
            </Paper>
          </Grid>
        )}
      </Grid>
    </CinematicSection>
  );
};

export default Studio;
