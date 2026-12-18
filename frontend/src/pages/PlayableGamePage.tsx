import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PhaserPlayableGameCanvas from '../components/games/PhaserPlayableGameCanvas';
import { GameSession, GameSnapshot, parsePlayableGameDefinition } from '../games/playableGame';
import apiClient from '../services/api';
import CinematicSection from '../components/cinematic/sections/CinematicSection';
import CineLoader from '../components/cinematic/sections/CineLoader';
import './PlayableGamePage.css';

/**
 * Game world arcade: a finished 2D build plays inside a cabinet with a live
 * HUD (score, crystal meter, hearts, countdown), CRT glass over the canvas
 * and a stage-clear / game-over card. Game logic is unchanged.
 */
const PlayableGamePage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { jobId = '' } = useParams();
  const [definition, setDefinition] = useState<ReturnType<typeof parsePlayableGameDefinition>>(null);
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [runId, setRunId] = useState(0);
  const num = (n: number) => new Intl.NumberFormat(i18n.language.startsWith('fa') ? 'fa-IR' : 'en-US').format(n);

  useEffect(() => {
    let active = true;
    const loadGame = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const response = await apiClient.getJobStatus(jobId);
        const job = response.data;
        if (!response.success || !job) throw new Error(t('playGame.jobNotFound'));
        if (job.type !== 'game_build' || job.status !== 'completed') {
          throw new Error(t('playGame.jobNotPlayable'));
        }
        const playableDefinition = parsePlayableGameDefinition(
          job.result?.metadata?.playableGame,
        );
        if (!playableDefinition) throw new Error(t('playGame.invalidDefinition'));
        if (active) setDefinition(playableDefinition);
      } catch (error) {
        if (active) {
          setLoadError(error instanceof Error ? error.message : t('playGame.loadFailed'));
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    if (jobId) void loadGame();
    else {
      setLoadError(t('playGame.jobNotFound'));
      setLoading(false);
    }

    return () => {
      active = false;
    };
  }, [jobId, t]);

  const handleSnapshot = useCallback((nextSnapshot: GameSnapshot) => {
    setSnapshot(nextSnapshot);
  }, []);
  const handleRuntimeError = useCallback((message: string) => {
    setRuntimeError(message);
  }, []);

  const restartGame = () => {
    setRuntimeError(null);
    setSnapshot(null);
    setRunId((value) => value + 1);
  };

  const initialSnapshot = useMemo(
    () => (definition ? new GameSession(definition).snapshot() : null),
    [definition],
  );
  const visibleSnapshot = snapshot || initialSnapshot;
  const status = visibleSnapshot?.status;
  const ended = status === 'won' || status === 'lost';

  const endMessage = status === 'won'
    ? t('playGame.won')
    : status === 'lost'
      ? t(visibleSnapshot?.endReason === 'timeout' ? 'playGame.lostTimeout' : 'playGame.lostLives')
      : null;

  const score = visibleSnapshot?.score ?? 0;
  const collected = visibleSnapshot?.collectedCrystals ?? 0;
  const total = visibleSnapshot?.totalCrystals ?? 0;
  const maxLives = definition?.rules.startingLives ?? 0;
  const lives = visibleSnapshot?.lives ?? maxLives;
  const timeLimit = definition?.rules.timeLimitSeconds ?? 0;
  const seconds = Math.max(0, Math.ceil(visibleSnapshot?.secondsRemaining ?? timeLimit));
  const crystalPct = total > 0 ? Math.round((collected / total) * 100) : 0;
  const timePct = timeLimit > 0 ? Math.max(0, Math.min(100, (seconds / timeLimit) * 100)) : 0;
  const clock = `${num(Math.floor(seconds / 60))}:${num(seconds % 60).padStart(2, num(0))}`;

  return (
    <CinematicSection
      section="game"
      wide
      className="arc-page"
      testId="playable-game-page"
      eyebrow={t('playGame.eyebrow')}
      title={definition?.title || t('playGame.title')}
      lead={definition?.description}
      actions={<Link className="cmd is-ghost is-sm" to="/jobs">{t('playGame.backToJobs')}</Link>}
    >
      {loading && <CineLoader section="game" label={t('playGame.loading')} />}
      {loadError && <p className="arc-alert is-error" role="alert">{loadError}</p>}
      {runtimeError && (
        <p className="arc-alert is-error" role="alert">
          {t('playGame.runtimeFailed')}: {runtimeError}
        </p>
      )}

      {definition && !loadError && (
        <section className={`arc-cabinet ${ended ? `is-${status}` : ''}`} aria-label={t('playGame.cabinet')}>
          <span className="arc-marquee" aria-hidden="true" />
          <div className="arc-hud" role="group" aria-label={t('playGame.hud')}>
            <div className="arc-stat arc-score">
              <span className="arc-label">{t('playGame.score')}</span>
              <span className="arc-value" aria-live="polite">{num(score)}</span>
            </div>
            <div className="arc-stat arc-crystals">
              <span className="arc-label">{t('playGame.crystals')}</span>
              <span className="arc-value">{num(collected)}/{num(total)}</span>
              <span className="arc-meter" aria-hidden="true"><i style={{ inlineSize: `${crystalPct}%` }} /></span>
            </div>
            <div className="arc-stat arc-lives">
              <span className="arc-label">{t('playGame.lives')}</span>
              <span className="arc-hearts" role="img" aria-label={`${t('playGame.lives')}: ${num(lives)}`}>
                {Array.from({ length: Math.max(maxLives, lives) }, (_, i) => (
                  <i key={i} className={i < lives ? 'is-full' : ''} aria-hidden="true" />
                ))}
              </span>
            </div>
            <div className={`arc-stat arc-time ${seconds <= 10 && !ended ? 'is-low' : ''}`}>
              <span className="arc-label">{t('playGame.time')}</span>
              <span className="arc-value" dir="ltr">{clock}</span>
              <span className="arc-meter" aria-hidden="true"><i style={{ inlineSize: `${timePct}%` }} /></span>
            </div>
            <button type="button" className="cmd is-sm arc-restart" onClick={restartGame}>
              {t('playGame.restart')}
            </button>
          </div>

          <div className="arc-screen">
            <div className="arc-canvas">
              <PhaserPlayableGameCanvas
                key={runId}
                definition={definition}
                onSnapshot={handleSnapshot}
                onError={handleRuntimeError}
              />
            </div>
            <span className="arc-crt" aria-hidden="true" />
            {endMessage && (
              <div className={`arc-end is-${status}`} role="status">
                <p className="arc-end-kicker" aria-hidden="true">
                  {status === 'won' ? t('playGame.stageClear') : t('playGame.gameOver')}
                </p>
                <p className="arc-end-title">{endMessage}</p>
                <p className="arc-end-score">{t('playGame.finalScore')}: {num(score)}</p>
                <button type="button" className="cmd" onClick={restartGame}>
                  {t('playGame.playAgain')}
                </button>
              </div>
            )}
          </div>

          <footer className="arc-foot">
            <span className="arc-keys" aria-hidden="true" dir="ltr">
              <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><b>/</b><kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd>
            </span>
            <p className="arc-howto">{t('playGame.instructions')}</p>
          </footer>
        </section>
      )}
    </CinematicSection>
  );
};

export default PlayableGamePage;
