import React, { useEffect, useState } from 'react';
import { useSearchParams, Link as RouterLink } from 'react-router-dom';
import {
  Container,
  Grid,
  Paper,
  TextField,
  Button,
  Typography,
  ToggleButton,
  ToggleButtonGroup,
  Alert,
  LinearProgress,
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

type ContentType = 'image' | 'video' | 'audio' | 'speech' | 'game';

interface SceneDraft {
  name: string;
  description: string;
}

const MAX_SCENES = 12;

const Studio: React.FC = () => {
  const { t } = useTranslation();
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
  const [gameMode, setGameMode] = useState<'create' | 'build'>('build');
  const [availableProjects, setAvailableProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [queuedJobId, setQueuedJobId] = useState<string | null>(null);
  const [generationStatus, setGenerationStatus] = useState<string | null>(null);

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
    if (!prompt.trim()) return 'Game prompt is required';
    if (prompt.trim().length > 4000) return 'Game prompt must be 4000 characters or fewer';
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
      const gamePrompt = prompt.trim();
      const title = (gamePrompt.split(/[.!?؟\\n]/)[0] || 'SINA Game').trim().slice(0, 120);
      const sceneDescriptions = gamePrompt
        .split(/[.!?؟\\n]+/)
        .map((part) => part.trim())
        .filter(Boolean)
        .slice(0, MAX_SCENES);
      const generatedScenes = (sceneDescriptions.length ? sceneDescriptions : [gamePrompt]).map((description, index) => ({
        name: `Scene ${index + 1}`,
        description: description.slice(0, 2000),
      }));
      const res = await apiClient.createGameJob(
        {
          title,
          description: gamePrompt,
          genre: genre.trim() || 'adventure',
          artStyle: artStyle.trim() || 'cinematic',
          scenes: generatedScenes,
        },
        'build',
        selectedProjectId || undefined,
      );

      if (res?.success && res.data) {
        setQueuedJobId(res.data.jobId);
        setSuccess(
          t(gameMode === 'build' ? 'creation.gameBuildQueued' : 'creation.gameQueued'),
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
      setError('Prompt is required');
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
        throw new Error(created.error?.message || 'The generation job could not be created.');
      }

      const deadline = Date.now() + 5 * 60 * 1000;
      let completedJob: import('../types').Job | null = null;
      setGenerationStatus('queued');

      while (Date.now() < deadline) {
        await new Promise((resolve) => window.setTimeout(resolve, 2000));
        const polled = await apiClient.getJobStatus(jobId);
        if (!polled.success || !polled.data) {
          throw new Error(polled.error?.message || 'Could not check generation status.');
        }

        const job = polled.data;
        setGenerationStatus(job.status);
        if (job.status === 'completed') {
          completedJob = job;
          break;
        }
        if (job.status === 'failed' || job.status === 'cancelled') {
          throw new Error(job.error?.message || `Generation ${job.status}.`);
        }
      }

      if (!completedJob) {
        throw new Error('Generation is taking longer than expected. Check the Jobs page for its status.');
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
        throw new Error('The job completed, but the provider did not return a playable media URL.');
      }

      setResult({
        ...metadata,
        image_url: contentType === 'image' ? mediaUrl : undefined,
        video_url: contentType === 'video' ? mediaUrl : undefined,
        audio_url: contentType === 'audio' || contentType === 'speech' ? mediaUrl : undefined,
        contentUrl: mediaUrl,
        format: completedJob.result?.format || output.format,
      });
      setSuccess('Content generated successfully!');
      setPrompt('');
    } catch (err: any) {
      setGenerationStatus(null);
      setError(
        err.response?.data?.error?.message || err.message || `Failed to generate ${contentType}`,
      );
    } finally {
      setLoading(false);
    }
  };

  const isGame = contentType === 'game';
  const canSubmit = isGame
    ? Boolean(prompt.trim())
    : Boolean(prompt.trim());

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Typography variant="h3" gutterBottom>
        {t('pages.studio')}
      </Typography>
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
                <ToggleButton value="speech">TTS</ToggleButton>
                <ToggleButton value="game">{t('creation.game')}</ToggleButton>
              </ToggleButtonGroup>
            </div>

            {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
            {success && <Alert severity="success" sx={{ mb: 2 }}>{success}</Alert>}
            {generationStatus && (
              <Alert severity="info" sx={{ mb: 2 }}>
                Job status: <strong>{generationStatus}</strong>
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
                <Alert severity="info">
                  Describe the complete game in one prompt. SINA will derive the title and scenes, generate the assets, and prepare the browser game build.
                </Alert>
                <TextField
                  label="Describe the game you want"
                  placeholder="For example: Create a 2D adventure game in a mysterious forest. The player collects crystals, avoids traps, and reaches the portal..."
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  multiline
                  rows={6}
                  fullWidth
                  disabled={loading}
                  inputProps={{ maxLength: 4000 }}
                />
                <Button component={RouterLink} to="/studio/3d" variant="outlined" color="secondary" fullWidth>
                  {t('creation.open3DBuilder')}
                </Button>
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
                      return projectId ? <MenuItem key={projectId} value={projectId}>{project.name}</MenuItem> : null;
                    })}
                  </Select>
                </FormControl>
              </Stack>
            ) : (
              <TextField
                label={t('creation.describe')}
                placeholder="Describe what you want to create..."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                multiline
                rows={4}
                fullWidth
                disabled={loading}
                sx={{ mb: 2 }}
              />
            )}

            <Button
              variant="contained"
              fullWidth
              size="large"
              sx={{ mt: 2 }}
              onClick={handleGenerate}
              disabled={loading || !canSubmit}
            >
              {loading ? t('common.loading') : t('creation.generate')}
            </Button>

            {loading && <LinearProgress sx={{ mt: 2 }} />}
          </Paper>
        </Grid>

        {result && !isGame && (
          <Grid item xs={12} md={6}>
            <Paper sx={{ p: 3 }}>
              <Typography variant="h6" gutterBottom>
                Result
              </Typography>
              {contentType === 'image' && result.image_url && (
                <Card>
                  <CardMedia component="img" image={result.image_url} alt="Generated" />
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
    </Container>
  );
};

export default Studio;
