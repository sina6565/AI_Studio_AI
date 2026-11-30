import React, { useEffect, useState } from 'react';
import { useSearchParams, Link as RouterLink } from 'react-router-dom';
import {
  Alert, Button, Card, CardMedia, Container, FormControl, Grid, InputLabel,
  LinearProgress, MenuItem, Paper, Select, Stack, TextField, ToggleButton,
  ToggleButtonGroup, Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import type { Job, Project } from '../types';

type ContentType = 'image' | 'video' | 'audio' | 'speech' | 'game';
const MAX_PROMPT_LENGTH = 4000;
const MAX_SCENES = 12;
const CONTENT_TYPES: ContentType[] = ['image', 'video', 'audio', 'speech', 'game'];

function getMediaUrl(job: Job): string {
  const output = job.output || {};
  const metadata = job.result?.metadata || output.metadata || {};
  return job.result?.contentUrl || output.url || output.contentUrl || metadata.image_url || metadata.video_url || metadata.audio_url || '';
}

const Studio: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [searchParams] = useSearchParams();
  const [contentType, setContentType] = useState<ContentType>('image');
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [result, setResult] = useState<{ url: string; type: ContentType } | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState('');
  const [jobId, setJobId] = useState('');
  const [jobStatus, setJobStatus] = useState('');
  const isPersian = i18n.language.startsWith('fa');

  useEffect(() => {
    const typeParam = searchParams.get('type');
    const promptParam = searchParams.get('prompt');
    if (typeParam && CONTENT_TYPES.includes(typeParam as ContentType)) setContentType(typeParam as ContentType);
    if (promptParam) setPrompt(promptParam.slice(0, MAX_PROMPT_LENGTH));
  }, [searchParams]);

  useEffect(() => {
    if (contentType !== 'game') return;
    let mounted = true;
    void apiClient.listProjects().then((response) => {
      if (mounted && response.success && response.data) setProjects(response.data);
    }).catch(() => { if (mounted) setProjects([]); });
    return () => { mounted = false; };
  }, [contentType]);

  const submit = async () => {
    const cleanPrompt = prompt.trim();
    setError(null);
    setSuccess(null);
    setResult(null);
    setJobId('');
    if (!cleanPrompt) { setError(isPersian ? 'شرح درخواست الزامی است.' : 'A description is required.'); return; }
    if (cleanPrompt.length > MAX_PROMPT_LENGTH) { setError(isPersian ? 'متن درخواست بیش از حد طولانی است.' : 'The prompt is too long.'); return; }

    setLoading(true);
    setJobStatus('submitting');
    try {
      if (contentType === 'game') {
        const sentences = cleanPrompt.split(/[.!?؟\n]+/).map((part) => part.trim()).filter(Boolean).slice(0, MAX_SCENES);
        const scenes = (sentences.length ? sentences : [cleanPrompt]).map((description, index) => ({ name: `Scene ${index + 1}`, description: description.slice(0, 2000) }));
        const title = (sentences[0] || cleanPrompt).slice(0, 120);
        const response = await apiClient.createGameJob({ title, description: cleanPrompt, genre: 'adventure', artStyle: 'cinematic', scenes }, 'build', projectId || undefined);
        if (!response.success || !response.data?.jobId) throw new Error(response.error?.message || 'Could not queue the game prototype.');
        setJobId(response.data.jobId);
        setJobStatus('queued');
        setSuccess(isPersian ? 'درخواست نمونهٔ بازی ثبت شد؛ وضعیت را در بخش کارها پیگیری کنید.' : 'Game prototype queued. Track progress in Jobs.');
        return;
      }

      const jobTypes: Record<Exclude<ContentType, 'game'>, string> = {
        image: 'image_generation', video: 'video_generation', audio: 'audio_generation', speech: 'text_to_speech',
      };
      const input = contentType === 'speech'
        ? { text: cleanPrompt, language: isPersian ? 'fa' : 'en' }
        : contentType === 'image'
          ? { prompt: cleanPrompt, size: '1024x1024', quality: 'standard' }
          : contentType === 'video'
            ? { prompt: cleanPrompt, duration: 10, fps: 24 }
            : { prompt: cleanPrompt, duration: 30 };
      const created = await apiClient.createJob({ type: jobTypes[contentType], input });
      const createdData = created.data as (typeof created.data & { jobId?: string }) | undefined;
      const id = createdData?.jobId || createdData?.id;
      if (!created.success || !id) throw new Error(created.error?.message || 'Could not create the generation job.');
      setJobId(id);
      const deadline = Date.now() + 5 * 60 * 1000;
      while (Date.now() < deadline) {
        await new Promise((resolve) => window.setTimeout(resolve, 2000));
        const polled = await apiClient.getJobStatus(id);
        if (!polled.success || !polled.data) throw new Error(polled.error?.message || 'Could not retrieve job status.');
        const job = polled.data;
        setJobStatus(job.progress?.stage || job.status);
        if (job.status === 'failed' || job.status === 'cancelled') throw new Error(job.error?.message || `Generation ${job.status}.`);
        if (job.status === 'completed') {
          const url = getMediaUrl(job);
          if (!url) throw new Error('The job completed without returning a playable media URL.');
          setResult({ url, type: contentType });
          setSuccess(isPersian ? 'خروجی با موفقیت آماده شد.' : 'Your output is ready.');
          return;
        }
      }
      throw new Error(isPersian ? 'ساخت ادامه دارد؛ وضعیت را در صفحهٔ کارها بررسی کنید.' : 'Generation is taking longer than expected. Check Jobs for its status.');
    } catch (err) {
      setError(err instanceof Error ? err.message : (isPersian ? 'ساخت خروجی ناموفق بود.' : 'Generation failed.'));
      setJobStatus('failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Container maxWidth="lg" sx={{ py: 4 }} dir={isPersian ? 'rtl' : 'ltr'}>
      <Typography variant="h3" gutterBottom>{t('pages.studio')}</Typography>
      <Grid container spacing={3}>
        <Grid item xs={12} md={result ? 6 : 12}>
          <Paper sx={{ p: { xs: 2, md: 3 } }}>
            <Typography variant="h6" gutterBottom>{t('creation.selectType')}</Typography>
            <ToggleButtonGroup value={contentType} exclusive onChange={(_, value: ContentType | null) => { if (value) setContentType(value); }} fullWidth sx={{ mb: 3, flexWrap: 'wrap' }}>
              {CONTENT_TYPES.map((type) => <ToggleButton key={type} value={type}>{t(`creation.${type === 'speech' ? 'audio' : type}`)}{type === 'speech' ? ' · TTS' : ''}</ToggleButton>)}
            </ToggleButtonGroup>
            {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
            {success && <Alert severity="success" sx={{ mb: 2 }}>{success}</Alert>}
            {jobStatus && <Alert severity="info" sx={{ mb: 2 }}>{isPersian ? 'وضعیت کار' : 'Job status'}: <strong>{jobStatus}</strong>{jobId ? ` · ${jobId}` : ''}</Alert>}
            <Stack spacing={2}>
              {contentType === 'game' && <Alert severity="info">{isPersian ? 'شرح بازی را بنویسید تا درخواست نمونهٔ مرورگری ثبت شود. خروجی UE5 به‌صورت خودکار تضمین نمی‌شود.' : 'Describe a game to queue a browser-prototype request. This does not guarantee a playable UE5 build.'}</Alert>}
              <TextField label={contentType === 'game' ? (isPersian ? 'شرح بازی' : 'Describe the game') : t('creation.describe')} placeholder={isPersian ? 'ایده‌تان را با جزئیات شرح دهید…' : 'Describe what you want to create…'} value={prompt} onChange={(event) => setPrompt(event.target.value)} multiline minRows={contentType === 'game' ? 6 : 4} fullWidth disabled={loading} inputProps={{ maxLength: MAX_PROMPT_LENGTH }} />
              {contentType === 'game' && <FormControl fullWidth disabled={loading}><InputLabel id="game-project-label">{t('creation.attachProject')}</InputLabel><Select labelId="game-project-label" value={projectId} label={t('creation.attachProject')} onChange={(event) => setProjectId(event.target.value)}><MenuItem value=""><em>{t('creation.noProject')}</em></MenuItem>{projects.map((project) => { const id = project.id || project._id; return id ? <MenuItem key={id} value={id}>{project.name}</MenuItem> : null; })}</Select></FormControl>}
              {contentType === 'game' && <Button component={RouterLink} to={`/studio/3d?prompt=${encodeURIComponent(prompt.trim())}`} variant="outlined" color="secondary">{t('creation.open3DBuilder')}</Button>}
              <Button variant="contained" fullWidth size="large" onClick={() => void submit()} disabled={loading || !prompt.trim()}>{loading ? t('common.loading') : t('creation.generate')}</Button>
              {loading && <LinearProgress />}
              <Button component={RouterLink} to="/jobs" variant="text">{t('creation.viewJobs')}</Button>
            </Stack>
          </Paper>
        </Grid>
        {result && <Grid item xs={12} md={6}><Paper sx={{ p: 3 }}><Typography variant="h6" gutterBottom>{isPersian ? 'خروجی آماده' : 'Generated output'}</Typography>{result.type === 'image' && <Card><CardMedia component="img" image={result.url} alt={isPersian ? 'تصویر تولیدشده' : 'Generated image'} /></Card>}{result.type === 'video' && <video controls style={{ width: '100%' }}><source src={result.url} /></video>}{(result.type === 'audio' || result.type === 'speech') && <audio controls style={{ width: '100%' }}><source src={result.url} /></audio>}<Button component="a" href={result.url} target="_blank" rel="noreferrer" variant="outlined" fullWidth sx={{ mt: 2 }}>{isPersian ? 'بازکردن یا دریافت خروجی' : 'Open or download output'}</Button></Paper></Grid>}
      </Grid>
    </Container>
  );
};

export default Studio;
