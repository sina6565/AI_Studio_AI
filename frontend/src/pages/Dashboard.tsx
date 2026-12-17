import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import { CreditBalance, creditsApi } from '../services/credits';
import type { Job, User } from '../types';
import { WORLDS } from '../components/cinematic/worlds';
import { WORLD_FX } from '../components/cinematic/fx/worldFx';
import { sfx } from '../components/cinematic/fx/sfx';
import CinematicSection, { GamePanel } from '../components/cinematic/sections/CinematicSection';
import CineLoader from '../components/cinematic/sections/CineLoader';
import KindIcon from '../components/shell/kindIcons';
import { isActive, jobHref, jobKind, jobTitle, percentOf, stageKey } from '../components/jobs/jobStages';
import '../theme/cosmic.css';
import './Dashboard.css';

const POLL_MS = 4000;

/**
 * Home after login, staged as the Command Deck: level-card hero with the
 * creation stats, a mission brief (one-idea box), the credit reserve gauge,
 * a world-select of the six painted worlds and the live mission log.
 */
const Dashboard: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [credits, setCredits] = useState<CreditBalance | null>(null);
  const [error, setError] = useState('');
  const [idea, setIdea] = useState('');
  const timer = useRef<number>();
  const number = (value: number) => new Intl.NumberFormat(i18n.language.startsWith('fa') ? 'fa-IR' : 'en-US').format(value);

  const loadJobs = useCallback(async () => {
    try {
      const res = await apiClient.listJobs();
      if (res.success && res.data) setJobs(res.data);
    } catch {
      setError(t('home.loadFailed'));
      setJobs((prev) => prev ?? []);
    }
  }, [t]);

  useEffect(() => {
    apiClient.getMe().then((res) => res.success && res.data && setUser(res.data)).catch(() => undefined);
    creditsApi.balance().then(setCredits).catch(() => setCredits(null));
    void loadJobs();
  }, [loadJobs]);

  // Live stages: poll while any job is still running.
  const anyActive = Boolean(jobs?.some(isActive));
  useEffect(() => {
    if (!anyActive) return undefined;
    timer.current = window.setInterval(() => { void loadJobs(); }, POLL_MS);
    return () => window.clearInterval(timer.current);
  }, [anyActive, loadJobs]);

  const recent = (jobs || []).slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 6);
  const counts = {
    total: jobs?.length ?? 0,
    active: jobs?.filter(isActive).length ?? 0,
    done: jobs?.filter((j) => j.status === 'completed').length ?? 0,
  };

  const go = (target: 'web' | 'game') => {
    const prompt = idea.trim();
    const query = prompt ? `prompt=${encodeURIComponent(prompt)}` : '';
    navigate(target === 'web' ? `/website-builder${query ? `?${query}` : ''}` : `/studio?type=game${query ? `&${query}` : ''}`);
  };

  const reserve = credits ? Math.min(100, Math.round((credits.balance / Math.max(1, credits.dailyGrant.cap)) * 100)) : 0;

  return (
    <CinematicSection
      section="dashboard"
      className="cd"
      eyebrow={t('home.eyebrow')}
      title={user ? t('home.greeting', { name: user.username }) : t('home.greetingAnon')}
      lead={t('app.subtitle')}
      stats={[
        { label: t('home.statTotal'), value: number(counts.total) },
        { label: t('home.statActive'), value: number(counts.active) },
        { label: t('home.statDone'), value: number(counts.done) },
      ]}
    >
      <div className="cd-top">
        <GamePanel code="M-01 · BRIEF" title={t('cineUi.dash.briefTitle')} className="cd-brief" labelledBy="brief-title">
          <form className="sx-idea" onSubmit={(e) => { e.preventDefault(); go('web'); }}>
            <label className="sx-input-wrap sx-idea-input cd-input">
              <span className="sx-input-icon" aria-hidden="true">✦</span>
              <input className="sx-input" value={idea} onChange={(e) => setIdea(e.target.value)} placeholder={t('home.ideaPlaceholder')}
                aria-label={t('home.ideaLabel')} dir="auto" maxLength={4000} data-testid="idea-input" />
            </label>
            <div className="sx-idea-actions">
              <button type="submit" className="cmd" data-testid="idea-web"><KindIcon kind="web" /> {t('home.buildWebsite')}</button>
              <button type="button" className="cmd is-ghost" onClick={() => go('game')} data-testid="idea-game"><KindIcon kind="game" /> {t('home.buildGame')}</button>
            </div>
          </form>
        </GamePanel>
        <GamePanel code="R-01 · RESERVE" title={t('cineUi.dash.reserveTitle')} as="aside" className="cd-reserve" labelledBy="reserve-title">
          <div className="cd-gauge" style={{ ['--v' as string]: reserve } as React.CSSProperties} aria-hidden="true"><i /></div>
          <p className="cd-balance" data-testid="home-balance">{credits ? number(credits.balance) : '—'}</p>
          {credits && (
            <p className="sx-muted sx-small">
              {t('home.dailyGrant', { amount: number(credits.dailyGrant.amount) })} · {t('home.adsToday', { count: number(credits.ads.todayCount), cap: number(credits.ads.dailyCap) })}
            </p>
          )}
          <div className="cd-reserve-actions">
            <Link to="/earn-credits" className="cmd is-sm">▶ {t('home.earn')}</Link>
            <Link to="/plus" className="cmd is-sm is-ghost">{t('home.plus')}</Link>
          </div>
        </GamePanel>
      </div>

      <section className="cd-section" aria-labelledby="worlds-title">
        <div className="cd-head">
          <span className="gp-code" dir="ltr" aria-hidden="true">{'W-SEL'}</span>
          <h2 id="worlds-title" className="gp-title">{t('cineUi.dash.worldsTitle')}</h2>
          <p className="sx-muted">{t('cineUi.dash.worldsLead')}</p>
        </div>
        <div className="cd-worlds">
          {WORLDS.map((world, i) => (
            <button
              key={world.key}
              type="button"
              className={`cd-world cd-world-${world.key}`}
              style={{ '--wc': world.color, '--wa': world.accent, '--i': i } as React.CSSProperties}
              onClick={() => { sfx.cue('ui-select'); navigate(world.route); }}
              onMouseEnter={() => sfx.cue('ui-hover')}
              data-testid={`world-${world.key}`}
            >
              <span className="cd-world-art" aria-hidden="true">
                <img src={world.scene} alt="" loading="lazy" decoding="async" />
              </span>
              <img className="cd-world-planet" src={world.planetSmall} alt="" aria-hidden="true" loading="lazy" decoding="async" width={84} height={84} />
              <span className="cd-world-code" dir="ltr" aria-hidden="true">{WORLD_FX[world.key].sector}</span>
              {world.plus && <span className="cd-world-plus">{t('cineUi.dash.plus')}</span>}
              <span className="cd-world-body">
                <span className="cd-world-name">{t(`shell.worlds.${world.key}.name`)}</span>
                <span className="cd-world-desc">{t(`shell.worlds.${world.key}.desc`)}</span>
                <span className="cd-world-foot">
                  <span className="sx-badge is-live">{t('home.live')}</span>
                  <span className="cd-world-enter">{t('cineUi.dash.enter')} <span aria-hidden="true">→</span></span>
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="cd-section" aria-labelledby="jobs-title">
        <div className="cd-head is-row">
          <span className="gp-code" dir="ltr" aria-hidden="true">{'LOG'}</span>
          <h2 id="jobs-title" className="gp-title">{t('cineUi.dash.logTitle')}</h2>
          <Link to="/jobs" className="sx-link cd-viewall">{t('home.viewAll')}</Link>
        </div>
        {error && <div className="sx-alert">{error}</div>}
        {jobs === null && <CineLoader section="dashboard" label={t('cineUi.dash.loadingLog')} />}
        {jobs !== null && recent.length === 0 && (
          <div className="gp cd-empty">
            <p>{t('home.emptyTitle')}</p>
            <p className="sx-muted">{t('home.emptyLead')}</p>
          </div>
        )}
        {recent.length > 0 && (
          <ul className="cd-log">
            {recent.map((job) => {
              const active = isActive(job);
              const kind = jobKind(job);
              return (
                <li key={job.id}>
                  <Link to={jobHref(job)} className={`cd-job is-${job.status}`} data-testid="home-job">
                    <span className="cd-job-icon" aria-hidden="true"><KindIcon kind={kind} /></span>
                    <span className="cd-job-main">
                      <span className="cd-job-title">{jobTitle(job) || t(`home.kind.${kind}`)}</span>
                      <span className="cd-job-stage">
                        {active ? <CineLoader variant="inline" section="dashboard" label={t(stageKey(job), { defaultValue: t('stages.processing') })} testId="job-stage" />
                          : t(stageKey(job), { defaultValue: t('stages.processing') })}
                      </span>
                      {active && <span className="cd-energy" aria-hidden="true"><span style={{ inlineSize: `${percentOf(job)}%` }} /></span>}
                      {job.status === 'failed' && <span className="sx-job-refund">{t('home.refunded')}</span>}
                    </span>
                    <span className={`sx-badge ${job.status === 'completed' ? 'is-live' : active ? 'is-gold' : ''}`}>{t(`home.status.${job.status}`)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </CinematicSection>
  );
};

export default Dashboard;
