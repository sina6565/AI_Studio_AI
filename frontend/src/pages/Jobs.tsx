import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { parsePlayableGameDefinition } from '../games/playableGame';
import { Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Button, Typography, Chip, LinearProgress, Alert, Card, CardMedia } from '@mui/material';
import { useTranslation } from 'react-i18next';
import PlusBadge from '../components/plus/PlusBadge';
import apiClient from '../services/api';
import { Job } from '../types';
import SceneViewerPreviewDialog, {
  isSceneViewerPreviewManifest,
  safePreviewImageUrl,
  SceneViewerPreviewManifest,
} from '../components/games/SceneViewerPreviewDialog';
import GameIterationPanel from '../components/games/GameIterationPanel';
import CinematicSection from '../components/cinematic/sections/CinematicSection';
import CineLoader from '../components/cinematic/sections/CineLoader';

const Jobs: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [buildNotice, setBuildNotice] = useState<string | null>(null);
  const [buildingJobId, setBuildingJobId] = useState<string | null>(null);
  const num = (n: number) => new Intl.NumberFormat(i18n.language.startsWith('fa') ? 'fa-IR' : 'en-US').format(n);
  const [previewManifest, setPreviewManifest] = useState<SceneViewerPreviewManifest | null>(null);

  useEffect(() => {
    // Only the first load shows the loader; the 3-second polls refresh in place.
    const loadJobs = async () => {
      try {
        const res = await apiClient.listJobs();
        if (res.success && res.data) {
          setJobs(res.data);
        }
      } catch (err: any) {
        setError(err.response?.data?.error?.message || t('jobs.loadFailed'));
      } finally {
        setLoading(false);
      }
    };

    loadJobs();
    const interval = setInterval(loadJobs, 3000);
    return () => clearInterval(interval);
  }, [t]);

  const handleCancel = async (jobId: string) => {
    try {
      await apiClient.cancelJob(jobId);
      setJobs(jobs.map((j) => (j.id === jobId ? { ...j, status: 'cancelled' } : j)));
    } catch (err: any) {
      setError(err.response?.data?.error?.message || t('jobs.cancelFailed'));
    }
  };

  const handlePlayGodotGame = async (jobId: string) => {
    // Open the tab synchronously (popup blockers), then point it at the tokenized URL.
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    try {
      const res = await apiClient.getGamePreviewUrl(jobId);
      if (res?.success && res.data?.url) {
        if (tab) tab.location.href = res.data.url;
        else window.location.href = res.data.url;
        return;
      }
      tab?.close();
      setError(t('jobs.godotPreviewFailed'));
    } catch {
      tab?.close();
      setError(t('jobs.godotPreviewFailed'));
    }
  };

  /** Android (APK) export: Plus-only; the server answers with a FA/EN message (gate, quota, or not ready yet). */
  const handleExportApk = async (jobId: string) => {
    setError(null);
    try {
      await apiClient.exportGameApk(jobId);
    } catch (err: any) {
      const details = err?.response?.data?.error?.details;
      const lang = i18n.language.startsWith('fa') ? 'fa' : 'en';
      setError(details?.messages?.[lang] || err?.response?.data?.error?.message || t('jobs.loadFailed'));
    }
  };

  const handleBuildPlayableGame = async (sourceJob: Job, manifest: SceneViewerPreviewManifest) => {
    setError(null);
    setBuildNotice(null);
    setBuildingJobId(sourceJob.id);
    try {
      const projectId = typeof sourceJob.metadata?.projectId === 'string'
        ? sourceJob.metadata.projectId
        : undefined;
      const response = await apiClient.buildGameJob(manifest, projectId);
      if (response.success && response.data) {
        setBuildNotice(t('jobs.playableBuildQueued', { jobId: response.data.jobId }));
      } else {
        setError(t('creation.gameQueuedFailed'));
      }
    } catch (err: any) {
      setError(err.response?.data?.error?.message || t('creation.gameQueuedFailed'));
    } finally {
      setBuildingJobId(null);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed':
        return 'success';
      case 'failed':
        return 'error';
      case 'processing':
        return 'info';
      case 'cancelled':
        return 'warning';
      default:
        return 'default';
    }
  };

  return (
    <CinematicSection
      section="jobs"
      wide
      title={t('pages.jobs')}
      lead={t('cineUi.jobs.lead')}
      stats={loading ? undefined : [
        { label: t('cineUi.jobs.active'), value: num(jobs.filter((j) => ['processing', 'pending', 'queued'].includes(j.status)).length) },
        { label: t('cineUi.jobs.done'), value: num(jobs.filter((j) => j.status === 'completed').length) },
        { label: t('cineUi.jobs.failed'), value: num(jobs.filter((j) => j.status === 'failed').length) },
      ]}
    >
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {buildNotice && <Alert severity="success" sx={{ mb: 2 }}>{buildNotice}</Alert>}
      {loading ? (
        <CineLoader section="jobs" label={t('cineUi.jobs.loading')} />
      ) : jobs.length === 0 ? (
        <Paper sx={{ p: 3, textAlign: 'center' }}>
          <Typography color="textSecondary">{t('common.noJobs')}</Typography>
        </Paper>
      ) : (
        <TableContainer component={Paper} className="cs-table">
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>{t('job.status')}</TableCell>
                <TableCell>{t('jobs.type')}</TableCell>
                <TableCell>{t('job.progress')}</TableCell>
                <TableCell>{t('job.created')}</TableCell>
                <TableCell>{t('jobs.actions')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {jobs.map((job) => {
                const manifestCandidate = job.result?.metadata?.manifest;
                const manifest = isSceneViewerPreviewManifest(manifestCandidate)
                  ? manifestCandidate
                  : null;
                const previewableManifest = job.type === 'game_build' ? manifest : null;
                const playableGame = job.type === 'game_build'
                  ? parsePlayableGameDefinition(job.result?.metadata?.playableGame)
                  : null;
                const artifact = job.result?.metadata?.artifact;
                const godotGame = (job.type === 'game_build' || job.type === 'game_edit')
                  && (job.result?.metadata?.engine === 'godot4' || job.type === 'game_edit');
                return (
                <React.Fragment key={job.id}>
                <TableRow key={job.id}>
                  <TableCell>
                    <Chip
                      label={t(`job.${job.status}`, { defaultValue: job.status })}
                      color={getStatusColor(job.status) as any}
                      size="small"
                    />
                  </TableCell>
                  <TableCell>{job.type === 'website_build' ? t('jobs.websiteBuild') : job.type === 'game_3d_preview' ? t('jobs.ue5Preview') : job.type === 'game_3d_build' ? t('jobs.ue5Build') : job.type === 'game_edit' ? t('gameEdit.jobType') : t(`job.types.${job.type}`, { defaultValue: job.type })}</TableCell>
                  <TableCell>
                    {job.progress && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <LinearProgress
                          variant="determinate"
                          value={job.progress.percentage}
                          sx={{ flex: 1 }}
                        />
                        <Typography variant="body2">{job.progress.percentage}%</Typography>
                      </div>
                    )}
                  </TableCell>
                  <TableCell>{new Date(job.createdAt).toLocaleString(i18n.language)}</TableCell>
                  <TableCell>
                    {['processing', 'pending', 'queued'].includes(job.status) && (
                      <Button size="small" color="error" onClick={() => handleCancel(job.id)}>
                        {t('common.cancel')}
                      </Button>
                    )}
                    {job.status === 'completed' && job.result?.contentUrl && (
                      <a
                        href={job.result.contentUrl}
                        target={job.type === 'website_build' || job.type === 'game_3d_build' ? undefined : '_blank'}
                        rel="noreferrer"
                        download={job.type === 'website_build' || job.type === 'game_3d_build'
                          ? (typeof job.result.metadata?.filename === 'string' ? job.result.metadata.filename : job.type === 'game_3d_build' ? 'sina-unreal-project.zip' : 'website.html')
                          : undefined}
                        className="cmd is-sm is-ghost"
                      >
                        {t('job.download')}
                      </a>
                    )}
                    {job.status === 'completed' && (job.type === 'game_build' || job.type === 'game_edit') && job.result?.metadata?.engine === 'godot4' && (
                      <>
                        <Button size="small" variant="contained" onClick={() => handlePlayGodotGame(job.id)}>
                          {t('jobs.playGodotGame')}
                        </Button>
                        <Button size="small" variant="outlined" onClick={() => handleExportApk(job.id)} data-testid={`apk-${job.id}`}>
                          {t('plusPricing.apkExport')}&nbsp;<PlusBadge small />
                        </Button>
                      </>
                    )}
                    {job.status === 'completed' && playableGame && (
                      <Button
                        size="small"
                        component={Link}
                        to={`/play/${encodeURIComponent(job.id)}`}
                      >
                        {t('jobs.playGame')}
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
                {(job.error?.message || manifest || godotGame && ['completed', 'failed'].includes(job.status) || job.type === 'website_build' && job.status === 'completed' || ['game_3d_preview', 'game_3d_build'].includes(job.type) && job.status === 'completed') && (
                  <TableRow>
                    <TableCell colSpan={5} sx={{ bgcolor: 'rgba(255, 255, 255, 0.02)' }}>
                      {job.error?.message && (
                        <Alert severity="error" sx={{ mb: manifest ? 1 : 0 }}>
                          {job.error.code}: {job.error.message}
                        </Alert>
                      )}
                      {godotGame && ['completed', 'failed'].includes(job.status) && (
                        <GameIterationPanel job={job} onQueued={(id) => setBuildNotice(t('gameEdit.queued', { jobId: id }))} />
                      )}
                      {job.type === 'website_build' && job.status === 'completed' && (
                        <Alert severity="success" sx={{ mb: 1 }}>
                          {t('jobs.websiteReady')}: {String(job.result?.metadata?.filename || 'website.html')}
                        </Alert>
                      )}
                      {job.type === 'game_3d_preview' && job.status === 'completed' && (
                        <Alert severity="success" sx={{ mb: 1 }}>
                          {t('jobs.ue5PreviewReady')} — {String(job.result?.format || 'image/png')}
                        </Alert>
                      )}
                      {job.type === 'game_3d_build' && job.status === 'completed' && (
                        <Alert severity="success" sx={{ mb: 1 }}>
                          {t('jobs.ue5BuildReady')} — {String(job.result?.metadata?.engine || 'Unreal Engine 5')}
                        </Alert>
                      )}
                      {manifest && (
                        <div>
                          <Typography variant="subtitle2">
                            {t('game.manifest')}: {manifest.title} — {manifest.assetCount}{' '}
                            {t('game.assets')}, {manifest.scenes?.length || 0}{' '}
                            {t('game.scenes')}
                          </Typography>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                            {manifest.scenes.map((scene) => {
                              const imageUrl = safePreviewImageUrl(scene.imageUrl);
                              return imageUrl ? (
                                <Card key={scene.id || scene.name} sx={{ width: 120 }}>
                                  <CardMedia
                                    component="img"
                                    height="80"
                                    image={imageUrl}
                                    alt={scene.name}
                                  />
                                  <div style={{ padding: 4 }}>
                                    <Typography variant="caption">{scene.name}</Typography>
                                  </div>
                                </Card>
                              ) : null;
                            })}
                          </div>
                          {job.type === 'game_creation' && job.status === 'completed' && (
                            <Button
                              size="small"
                              variant="contained"
                              sx={{ mt: 1 }}
                              disabled={buildingJobId === job.id}
                              onClick={() => handleBuildPlayableGame(job, manifest)}
                            >
                              {buildingJobId === job.id ? t('common.loading') : t('jobs.buildPlayableGame')}
                            </Button>
                          )}
                        </div>
                      )}
                      {artifact && (
                        <div style={{ marginTop: manifest ? 16 : 0 }}>
                          <Typography variant="subtitle2">{t('jobs.artifact')}</Typography>
                          <Typography variant="caption" color="text.secondary" display="block">
                            {artifact.filename} &middot; {artifact.format} &middot;{' '}
                            {artifact.sceneCount} {t('game.scenes')}
                          </Typography>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                            <Button
                              size="small"
                              variant="contained"
                              component="a"
                              href={job.result?.contentUrl}
                              download={artifact.filename}
                            >
                              {t('jobs.downloadArtifact')}
                            </Button>
                            {previewableManifest && (
                              <Button
                                size="small"
                                variant="outlined"
                                aria-label={t('jobs.previewSceneViewer')}
                                onClick={() => setPreviewManifest(previewableManifest)}
                              >
                                {t('jobs.previewSceneViewer')}
                              </Button>
                            )}
                          </div>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            display="block"
                            sx={{ mt: 1 }}
                          >
                            {t('jobs.artifactHint')}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" display="block">
                          </Typography>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                )}
                </React.Fragment>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      {previewManifest && (
        <SceneViewerPreviewDialog
          open
          manifest={previewManifest}
          onClose={() => setPreviewManifest(null)}
        />
      )}
    </CinematicSection>
  );
};

export default Jobs;
