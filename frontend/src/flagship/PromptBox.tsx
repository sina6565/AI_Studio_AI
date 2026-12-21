import { useEffect, useId, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import { openAuthModal } from '../components/auth/authModal';
import Icon from '../components/brand/Icons';
import { WORLDS, type WorldKey } from '../components/cinematic/worlds';
import { openGuestGate } from '../explore/guest';
import { CAMPAIGN_MODE } from '../launch/campaign';

/** Where a prompt goes: the world's own page, carrying the idea as ?prompt=. */
export function promptRoute(world: WorldKey, idea: string): string {
  const w = WORLDS.find((x) => x.key === world) ?? WORLDS[0];
  const text = idea.trim().slice(0, 500);
  if (!text) return w.route;
  return `${w.route}${w.route.includes('?') ? '&' : '?'}prompt=${encodeURIComponent(text)}`;
}

/**
 * Prompt-first hero (benchmark pattern 1): one glass prompt box plus the six
 * worlds as chips. During the launch campaign nothing runs: submitting opens
 * the "Coming soon — register your email" dialog. Outside the campaign a
 * signed-out visitor gets the sign-up modal, a signed-in one goes straight to
 * the world with the idea filled in.
 */
export default function PromptBox({ motion, onWorld }: { motion: boolean; onWorld?: (k: WorldKey) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const id = useId();
  const [idea, setIdea] = useState('');
  const [world, setWorld] = useState<WorldKey>('game');
  const [hintWorld, setHintWorld] = useState<WorldKey>('game');

  // The placeholder cycles through one example per world until the visitor picks or types.
  useEffect(() => {
    if (!motion || idea) return undefined;
    const timer = window.setInterval(() => {
      setHintWorld((k) => WORLDS[(WORLDS.findIndex((w) => w.key === k) + 1) % WORLDS.length].key);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [motion, idea]);

  const pick = (k: WorldKey) => {
    setWorld(k);
    setHintWorld(k);
    onWorld?.(k);
  };

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const route = promptRoute(world, idea);
    const token = apiClient.getToken();
    if (CAMPAIGN_MODE) {
      openGuestGate({ redirect: route });
      return;
    }
    if (!token) {
      openAuthModal({ mode: 'signup', redirect: route });
      return;
    }
    navigate(route);
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  const current = WORLDS.find((w) => w.key === world) ?? WORLDS[0];

  return (
    <form className="fh-prompt glass glass-rim" onSubmit={submit} data-testid="hero-prompt" style={{ ['--wc' as string]: current.color }}>
      <span className="glass-sheen" aria-hidden="true" />
      <label className="fh-sr" htmlFor={`${id}-idea`}>{t('flagship.prompt.label')}</label>
      <textarea
        id={`${id}-idea`}
        className="fh-prompt-input"
        rows={2}
        maxLength={500}
        value={idea}
        onChange={(e) => setIdea(e.target.value)}
        onKeyDown={onKey}
        placeholder={t(`flagship.prompt.placeholder.${idea ? world : hintWorld}`)}
        aria-describedby={`${id}-hint`}
      />
      <div className="fh-prompt-row">
        <div className="fh-chips" role="radiogroup" aria-label={t('flagship.prompt.worldsLabel')}>
          {WORLDS.map((w) => (
            <button
              key={w.key}
              type="button"
              role="radio"
              aria-checked={world === w.key}
              className={`fh-chip ${world === w.key ? 'is-on' : ''}`}
              style={{ ['--wc' as string]: w.color }}
              onClick={() => pick(w.key)}
            >
              <img src={w.planetSmall} alt="" width={20} height={20} loading="lazy" decoding="async" />
              <span>{t(`cine.planets.${w.key}`)}</span>
            </button>
          ))}
        </div>
        <button type="submit" className="gl-btn-gold fh-go">
          <span>{t('flagship.prompt.submit')}</span>
          <Icon name="chevron" size={16} className="gl-flip" />
        </button>
      </div>
      <p className="fh-prompt-hint" id={`${id}-hint`}>{CAMPAIGN_MODE ? t('flagship.prompt.soon') : t('flagship.prompt.hint')}</p>
    </form>
  );
}
