import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import { CreditBalance, creditsApi } from '../services/credits';
import type { Job, User } from '../types';
import { APP_WORLDS } from '../components/shell/worlds';
import KindIcon from '../components/shell/kindIcons';
import { isActive, jobHref, jobKind, jobTitle, percentOf, stageKey } from '../components/jobs/jobStages';
import '../theme/cosmic.css';
import './Dashboard.css';

const POLL_MS = 4000;

/** Home after login: greeting + one-idea box, credits, the six worlds, recent jobs with live stages. */
const Dashboard: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [credits, setCredits] = useState<CreditBalance | null>(null);
  const [error, setError] = useState('');
  const [idea, setIdea] = useState('');
  const [soon, setSoon] = useState<string | null>(null);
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

  return (
    <main className="sx-home">
      <section className="sx-home-hero sx-glass sx-neon">
        <div className="sx-home-hero-copy">
          <p className="sx-eyebrow">{t('home.eyebrow')}</p>
          <h1 className="sx-home-title sx-display">
            {user ? t('home.greeting', { name: user.username }) : t('home.greetingAnon')}
          </h1>
          <p className="sx-muted">{t('app.subtitle')}</p>
          <form className="sx-idea" onSubmit={(e) => { e.preventDefault(); go('web'); }}>
            <label className="sx-input-wrap sx-idea-input">
              <span className="sx-input-icon" aria-hidden="true">✦</span>
              <input className="sx-input" value={idea} onChange={(e) => setIdea(e.target.value)} placeholder={t('home.ideaPlaceholder')}
                aria-label={t('home.ideaLabel')} dir="auto" maxLength={4000} data-testid="idea-input" />
            </label>
            <div className="sx-idea-actions">
              <button type="submit" className="sx-btn sx-btn-gold" data-testid="idea-web"><KindIcon kind="web" /> {t('home.buildWebsite')}</button>
              <button type="button" className="sx-btn sx-btn-outline-gold" onClick={() => go('game')} data-testid="idea-game"><KindIcon kind="game" /> {t('home.buildGame')}</button>
            </div>
          </form>
        </div>
        <aside className="sx-home-credits" aria-label={t('home.creditsTitle')}>
          <p className="sx-label">{t('home.creditsTitle')}</p>
          <p className="sx-home-balance sx-gold-text sx-display" data-testid="home-balance">{credits ? number(credits.balance) : '—'}</p>
          {credits && (
            <p className="sx-muted sx-small">
              {t('home.dailyGrant', { amount: number(credits.dailyGrant.amount) })} · {t('home.adsToday', { count: number(credits.ads.todayCount), cap: number(credits.ads.dailyCap) })}
            </p>
          )}
          <div className="sx-home-credit-actions">
            <Link to="/earn-credits" className="sx-btn sx-btn-sm sx-btn-gold">▶ {t('home.earn')}</Link>
            <Link to="/plus" className="sx-btn sx-btn-sm sx-btn-ghost">{t('home.plus')}</Link>
          </div>
          <dl className="sx-home-stats">
            <div><dt>{t('home.statTotal')}</dt><dd>{number(counts.total)}</dd></div>
            <div><dt>{t('home.statActive')}</dt><dd>{number(counts.active)}</dd></div>
            <div><dt>{t('home.statDone')}</dt><dd>{number(counts.done)}</dd></div>
          </dl>
        </aside>
      </section>

      <section className="sx-home-section" aria-labelledby="worlds-title">
        <div className="sx-section-head">
          <h2 id="worlds-title" className="sx-display">{t('home.worldsTitle')}</h2>
          <p className="sx-muted">{t('home.worldsLead')}</p>
        </div>
        <div className="sx-worlds">
          {APP_WORLDS.map((world) => (
            <button
              key={world.key}
              type="button"
              className={`sx-world sx-glass ${world.live ? 'is-live' : 'is-soon'}`}
              style={{ '--world': world.color } as React.CSSProperties}
              onClick={() => (world.live && world.route ? navigate(world.route) : setSoon(world.key))}
              data-testid={`world-${world.key}`}
            >
              <img className="sx-world-art" src={world.image} alt="" loading="lazy" width={320} height={220} />
              <span className="sx-world-body">
                <span className="sx-world-name sx-display">{t(`shell.worlds.${world.key}.name`)}</span>
                <span className="sx-world-desc">{t(`shell.worlds.${world.key}.desc`)}</span>
                <span className={`sx-badge ${world.live ? 'is-live' : ''}`}>{world.live ? t('home.live') : t('home.soon')}</span>
              </span>
              <span className="sx-world-enter" aria-hidden="true">{world.live ? '→' : '⏳'}</span>
            </button>
          ))}
        </div>
        {soon && (
          <div className="sx-alert is-info sx-soon-note" role="status">
            {t('home.soonNote', { world: t(`shell.worlds.${soon}.name`) })}
            <button type="button" className="sx-text-btn" onClick={() => setSoon(null)}>{t('common.close')}</button>
          </div>
        )}
      </section>

      <section className="sx-home-section" aria-labelledby="jobs-title">
        <div className="sx-section-head is-row">
          <h2 id="jobs-title" className="sx-display">{t('home.recentTitle')}</h2>
          <Link to="/jobs" className="sx-link">{t('home.viewAll')}</Link>
        </div>
        {error && <div className="sx-alert">{error}</div>}
        {jobs === null && (
          <div className="sx-jobs" aria-busy="true">
            {[0, 1, 2].map((i) => <div key={i} className="sx-job sx-glass is-skeleton" />)}
          </div>
        )}
        {jobs !== null && recent.length === 0 && (
          <div className="sx-empty sx-glass">
            <p>{t('home.emptyTitle')}</p>
            <p className="sx-muted">{t('home.emptyLead')}</p>
          </div>
        )}
        {recent.length > 0 && (
          <ul className="sx-jobs">
            {recent.map((job) => {
              const active = isActive(job);
              const kind = jobKind(job);
              return (
                <li key={job.id}>
                  <Link to={jobHref(job)} className={`sx-job sx-glass is-${job.status}`} data-testid="home-job">
                    <span className="sx-job-icon" aria-hidden="true"><KindIcon kind={kind} /></span>
                    <span className="sx-job-main">
                      <span className="sx-job-title">{jobTitle(job) || t(`home.kind.${kind}`)}</span>
                      <span className="sx-job-stage">
                        {active && <span className="sx-spinner" aria-hidden="true" />}
                        {t(stageKey(job), { defaultValue: t('stages.processing') })}
                      </span>
                      {active && <span className="sx-progress"><span style={{ inlineSize: `${percentOf(job)}%` }} /></span>}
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
    </main>
  );
};

export default Dashboard;
