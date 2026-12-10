import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Alert, Button, Chip, Container, LinearProgress, Paper, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import apiClient from '../services/api';
import type { Job } from '../types';
import './WebsiteBuilder.css';

type Lang = 'en' | 'fa';
type SiteLanguage = 'auto' | Lang;

const POLL_INTERVAL_MS = 2000;
const POLL_DEADLINE_MS = 25 * 60 * 1000;

function decodeHtmlDataUrl(value?: string): string {
  const prefix = 'data:text/html;charset=utf-8;base64,';
  if (!value || !value.startsWith(prefix)) return '';
  try {
    const binary = window.atob(value.slice(prefix.length));
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

export function describeStage(t: Record<string, string>, job: Pick<Job, 'status' | 'progress'>): string {
  if (job.status === 'queued' || job.status === 'pending') return t.stage_queued;
  const stage = job.progress?.stage || '';
  const details = job.progress?.details || {};
  const base = t['stage_' + stage] || stage;
  if (stage === 'generating_page' && details.page) return `${base} ${details.index ?? ''}/${details.total ?? ''} (${details.page})…`;
  if (stage === 'repairing' && details.iteration) return `${base} ${details.iteration}/${details.maxRepairs ?? 3})…`;
  return base;
}

const WebsiteBuilder: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { t: tr, i18n } = useTranslation();
  const uiLanguage: Lang = i18n.language.startsWith('fa') ? 'fa' : 'en';
  // Page copy lives in the i18n dictionaries under `websiteBuilder`.
  const t = tr('websiteBuilder', { returnObjects: true }) as unknown as Record<string, string>;
  const direction = uiLanguage === 'fa' ? 'rtl' : 'ltr';
  const [prompt, setPrompt] = useState(() => searchParams.get('prompt') || '');
  const [siteLanguage, setSiteLanguage] = useState<SiteLanguage>('auto');
  const [instruction, setInstruction] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [stage, setStage] = useState('');
  const [percentage, setPercentage] = useState(0);
  const [jobId, setJobId] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [fallbackHtml, setFallbackHtml] = useState('');
  const [summary, setSummary] = useState<{ repairs: number; files: number; siteName?: string } | null>(null);
  const cancelled = useRef(false);

  useEffect(() => () => { cancelled.current = true; }, []);

  const pollUntilDone = async (id: string): Promise<Job> => {
    const deadline = Date.now() + POLL_DEADLINE_MS;
    let first = true;
    while (Date.now() < deadline && !cancelled.current) {
      if (!first) await new Promise((resolve) => window.setTimeout(resolve, POLL_INTERVAL_MS));
      first = false;
      const polled = await apiClient.getJobStatus(id);
      const job = polled.data;
      if (!polled.success || !job) throw new Error(polled.error?.message || t.failed);
      if (job.status === 'completed') return job;
      if (job.status === 'failed' || job.status === 'cancelled') throw new Error(job.error?.message || t.failed);
      setStage(describeStage(t, job));
      setPercentage(job.progress?.percentage || 0);
    }
    throw new Error(t.timeout);
  };

  const showResult = async (job: Job) => {
    const metadata = job.result?.metadata || job.output?.metadata || {};
    if (metadata.engine === 'website-builder-v2') {
      const preview = await apiClient.getWebsitePreviewUrl(job.id);
      if (!preview.success || !preview.data?.url) throw new Error(preview.error?.message || t.failed);
      setFallbackHtml('');
      setPreviewUrl(preview.data.url);
      setSummary({ repairs: metadata.build?.repairs?.length || 0, files: metadata.artifacts?.fileCount || 0, siteName: metadata.plan?.siteName });
      setStage(t.completed);
      return;
    }
    const html = String(metadata.html || decodeHtmlDataUrl(job.result?.contentUrl || job.output?.url) || '');
    if (!html.startsWith('<!doctype html>')) throw new Error(t.noArtifact);
    setPreviewUrl('');
    setFallbackHtml(html);
    setSummary(null);
    setStage(t.fallback);
  };

  const run = async (create: () => Promise<{ success: boolean; data?: { jobId: string }; error?: { message: string } }>) => {
    setBusy(true);
    setError('');
    setPercentage(0);
    setStage(t.stage_queued);
    try {
      const created = await create();
      const nextJobId = created.data?.jobId;
      if (!created.success || !nextJobId) throw new Error(created.error?.message || t.failed);
      setJobId(nextJobId);
      const job = await pollUntilDone(nextJobId);
      setPercentage(100);
      await showResult({ ...job, id: job.id || nextJobId });
    } catch (err) {
      setError(err instanceof Error ? err.message : t.failed);
      setStage('');
    } finally {
      setBusy(false);
    }
  };

  const generate = () => {
    if (prompt.trim().length < 8) { setError(t.promptRequired); return; }
    void run(() => apiClient.createWebsiteV2Job({ prompt: prompt.trim(), language: siteLanguage }));
  };

  const applyEdit = () => {
    if (!jobId || instruction.trim().length < 3) return;
    const parent = jobId;
    void run(() => apiClient.editWebsite(parent, instruction.trim())).then(() => setInstruction(''));
  };

  const download = async () => {
    if (!jobId) return;
    try {
      const blob = await apiClient.downloadWebsiteSource(jobId);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = ((summary?.siteName || 'sina-website').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || 'sina-website') + '-source.zip';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.failed);
    }
  };

  const hasV2Result = Boolean(previewUrl);

  return (
    <Container maxWidth="xl" className="website-builder" dir={direction} sx={{ py: { xs: 2, md: 4 } }}>
      <Stack spacing={1} sx={{ mb: 3 }}>
        <Chip label={t.eyebrow} color="info" variant="outlined" sx={{ alignSelf: 'flex-start', letterSpacing: 1 }} />
        <Typography variant="h3" fontWeight={800}>{t.title}</Typography>
        <Typography color="text.secondary">{t.subtitle}</Typography>
      </Stack>
      <Alert severity="info" sx={{ mb: 3 }}>{t.honest}</Alert>

      <Paper className="website-builder-panel" sx={{ p: { xs: 2, md: 3 }, mb: 3 }}>
        <Stack spacing={2}>
          <TextField
            label={t.promptLabel}
            placeholder={t.promptPlaceholder}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            fullWidth
            multiline
            minRows={3}
            disabled={busy}
            inputProps={{ maxLength: 4000, dir: 'auto' }}
          />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }} justifyContent="space-between">
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="body2" color="text.secondary">{t.siteLanguage}</Typography>
              <ToggleButtonGroup size="small" exclusive value={siteLanguage} onChange={(_e, value) => value && setSiteLanguage(value)} disabled={busy}>
                <ToggleButton value="auto">{t.auto}</ToggleButton>
                <ToggleButton value="en">{t.english}</ToggleButton>
                <ToggleButton value="fa">{t.persian}</ToggleButton>
              </ToggleButtonGroup>
            </Stack>
            <Button variant="contained" size="large" onClick={generate} disabled={busy} startIcon={<AutoAwesomeRoundedIcon />}>
              {busy ? t.generating : t.generate}
            </Button>
          </Stack>
        </Stack>
      </Paper>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {stage && (
        <Alert severity={stage === t.completed ? 'success' : stage === t.fallback ? 'warning' : 'info'} sx={{ mb: 2 }}>
          {stage}{jobId ? ` · ${t.job}: ${jobId}` : ''}
          {summary && stage === t.completed ? ` · ${summary.files} ${t.files} · ${summary.repairs} ${t.repairs}` : ''}
          {busy && <LinearProgress variant="determinate" value={percentage} sx={{ mt: 1 }} />}
        </Alert>
      )}

      <Paper className="website-builder-preview" sx={{ overflow: 'hidden' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} justifyContent="space-between" spacing={1} sx={{ p: 2, borderBottom: 1, borderColor: 'divider' }}>
          <Typography fontWeight={700}>{t.preview}</Typography>
          <Stack direction="row" spacing={1}>
            <Button size="small" variant="text" disabled={!hasV2Result} href={previewUrl || '#'} target="_blank" rel="noopener noreferrer" startIcon={<OpenInNewRoundedIcon />}>{t.openTab}</Button>
            <Button size="small" variant="outlined" disabled={!hasV2Result || busy} onClick={() => void download()} startIcon={<DownloadRoundedIcon />}>{t.download}</Button>
          </Stack>
        </Stack>
        {previewUrl && (
          <div className="website-builder-frame">
            <iframe title={t.frameTitle} src={previewUrl} sandbox="allow-scripts allow-forms allow-popups" referrerPolicy="no-referrer" />
          </div>
        )}
        {!previewUrl && fallbackHtml && (
          <div className="website-builder-frame"><iframe title={t.frameTitle} srcDoc={fallbackHtml} sandbox="" /></div>
        )}
        {!previewUrl && !fallbackHtml && <Typography color="text.secondary" sx={{ p: 3 }}>{t.draft}</Typography>}
        {hasV2Result && (
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ p: 2, borderTop: 1, borderColor: 'divider' }}>
            <TextField
              label={t.editLabel}
              placeholder={t.editPlaceholder}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              fullWidth
              size="small"
              disabled={busy}
              inputProps={{ maxLength: 2000, dir: 'auto' }}
            />
            <Button variant="contained" onClick={applyEdit} disabled={busy || instruction.trim().length < 3} startIcon={<EditRoundedIcon />} sx={{ whiteSpace: 'nowrap' }}>
              {t.applyEdit}
            </Button>
          </Stack>
        )}
      </Paper>
    </Container>
  );
};

export default WebsiteBuilder;
