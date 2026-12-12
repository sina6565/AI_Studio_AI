import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Chip, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import apiClient from '../../services/api';
import { Job } from '../../types';

/** Build score as stored on a Godot game job (result metadata, or error details for a failed build). */
export interface GameBuildScore {
  builds: boolean;
  soakClean: boolean;
  /** The genre has no soak probe yet: the soak was not run (not a failure). */
  soakSkipped?: boolean;
  promptMatch: { ok: boolean; passed: number; total: number; checks?: Array<{ check: string; expected: string; actual: string; pass: boolean }> };
  score: number;
}

export interface GameVersion {
  jobId: string;
  type: string;
  status: string;
  number: number | null;
  parentJobId: string | null;
  prompt: string;
  title: string | null;
  genre: string | null;
  edits: { source: string; applied: string[]; ignored: Array<{ op: string; reason: string }> } | null;
  buildScore: GameBuildScore | null;
  soak: { clean: boolean; reason?: string; frames?: number; restarts?: number } | null;
  error: { code: string; message: string } | null;
  createdAt: string;
}

export function isBuildScore(value: unknown): value is GameBuildScore {
  const v = value as GameBuildScore;
  return !!v && typeof v === 'object' && typeof v.builds === 'boolean' && typeof v.soakClean === 'boolean'
    && typeof v.score === 'number' && !!v.promptMatch && typeof v.promptMatch.passed === 'number' && typeof v.promptMatch.total === 'number';
}

/** The build score of a game job, from its result (completed) or its error details (failed). */
export function jobBuildScore(job: Job): GameBuildScore | null {
  const fromResult = job.result?.metadata?.buildScore;
  if (isBuildScore(fromResult)) return fromResult;
  const fromError = job.error?.details?.buildScore;
  return isBuildScore(fromError) ? fromError : null;
}

export const BuildScoreChips: React.FC<{ score: GameBuildScore }> = ({ score }) => {
  const { t } = useTranslation();
  return (
    <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" aria-label={t('gameEdit.buildScore')}>
      <Chip size="small" color={score.score >= 90 ? 'success' : score.score >= 60 ? 'warning' : 'error'} label={t('gameEdit.score', { score: score.score })} />
      <Chip size="small" variant="outlined" color={score.builds ? 'success' : 'error'} label={score.builds ? t('gameEdit.builds') : t('gameEdit.buildFailed')} />
      {score.soakSkipped
        ? <Chip size="small" variant="outlined" label={t('gameEdit.soakSkipped')} />
        : <Chip size="small" variant="outlined" color={score.soakClean ? 'success' : 'error'} label={score.soakClean ? t('gameEdit.soakClean') : t('gameEdit.soakFailed')} />}
      <Chip
        size="small"
        variant="outlined"
        color={score.promptMatch.ok ? 'success' : 'warning'}
        label={t('gameEdit.promptMatch', { passed: score.promptMatch.passed, total: score.promptMatch.total })}
      />
    </Stack>
  );
};

/**
 * Edit a finished Godot game with a short prompt (English or Persian) and see
 * its versions with their build scores. Each edit is a new game_edit job that
 * is rebuilt through every quality gate.
 */
const GameIterationPanel: React.FC<{ job: Job; onQueued?: (jobId: string) => void }> = ({ job, onQueued }) => {
  const { t } = useTranslation();
  const [prompt, setPrompt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [versions, setVersions] = useState<GameVersion[] | null>(null);
  const score = jobBuildScore(job);
  const canEdit = job.status === 'completed' && job.result?.metadata?.engine === 'godot4';

  const loadVersions = useCallback(async () => {
    try {
      const res = await apiClient.getGameVersions(job.id);
      if (res?.success && res.data) setVersions(res.data.versions);
    } catch {
      setVersions(null);
    }
  }, [job.id]);

  useEffect(() => {
    void loadVersions();
  }, [loadVersions]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = prompt.trim();
    if (text.length < 2) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiClient.createGameEditJob(job.id, text);
      if (res?.success && res.data) {
        setNotice(t('gameEdit.queued', { jobId: res.data.jobId }));
        setPrompt('');
        onQueued?.(res.data.jobId);
        void loadVersions();
      } else {
        setError(t('gameEdit.failed'));
      }
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || t('gameEdit.failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ marginTop: 8 }} data-testid={`game-iteration-${job.id}`}>
      {score && <BuildScoreChips score={score} />}
      {canEdit && (
        <form onSubmit={submit} style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <TextField
            size="small"
            sx={{ flex: 1, minWidth: 220 }}
            label={t('gameEdit.label')}
            placeholder={t('gameEdit.placeholder')}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            inputProps={{ maxLength: 500, dir: 'auto', 'aria-label': t('gameEdit.label') }}
            helperText={t('gameEdit.hint')}
          />
          <Button type="submit" variant="contained" size="medium" disabled={submitting || prompt.trim().length < 2}>
            {submitting ? t('common.loading') : t('gameEdit.submit')}
          </Button>
        </form>
      )}
      {notice && <Alert severity="success" sx={{ mt: 1 }}>{notice}</Alert>}
      {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
      {versions && versions.length > 1 && (
        <div style={{ marginTop: 12 }}>
          <Typography variant="subtitle2">{t('gameEdit.versions')}</Typography>
          <ol style={{ margin: 0, paddingInlineStart: 24 }}>
            {versions.map((v) => (
              <li key={v.jobId} style={{ marginBottom: 6 }}>
                <Typography variant="body2" component="span" sx={{ fontWeight: v.jobId === job.id ? 700 : 400 }}>
                  {t('gameEdit.version', { number: v.number ?? '?' })}
                  {' · '}
                  <bdi>{v.type === 'game_edit' ? v.prompt : t('gameEdit.original')}</bdi>
                  {' · '}
                  {v.status}
                </Typography>
                {v.edits?.applied?.length ? (
                  <Typography variant="caption" color="text.secondary" display="block">
                    {t('gameEdit.applied')}: <bdi>{v.edits.applied.join(t('gameEdit.separator'))}</bdi>
                  </Typography>
                ) : null}
                {v.error && (
                  <Typography variant="caption" color="error" display="block">
                    {v.error.code}: {v.error.message}
                  </Typography>
                )}
                {v.buildScore && <div style={{ marginTop: 4 }}><BuildScoreChips score={v.buildScore} /></div>}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
};

export default GameIterationPanel;
