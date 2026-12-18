import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sfx, type Ambience } from './sfx';
import { installReveal } from './reveal';
import './reveal.css';

/** Live sound state for UI (re-renders when the visitor mutes / first interacts). */
export function useSoundState(): { pref: boolean; enabled: boolean } {
  const [s, setS] = useState(() => ({ pref: sfx.isPreferred(), enabled: sfx.isEnabled() }));
  useEffect(() => sfx.subscribe((st) => setS({ pref: st.pref, enabled: st.enabled })), []);
  return s;
}

const INTERACTIVE = 'button, a[href], [role="button"], [role="tab"], [role="menuitem"], [role="radio"], [role="switch"], summary, label, select';

/**
 * Platform-wide interface sounds, mounted once at the app root:
 * hover ticks (mouse only), click/select, and the first-gesture unlock that
 * satisfies browser autoplay rules. Everything goes through `sfx`, so the mute
 * toggle silences all of it.
 */
export function useUiSounds(): void {
  useEffect(() => {
    sfx.install();
    let lastHover: Element | null = null;
    const onOver = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const el = (e.target as Element | null)?.closest?.(INTERACTIVE) ?? null;
      if (!el || el === lastHover) return;
      lastHover = el;
      if ((el as HTMLButtonElement).disabled || el.closest('[data-sfx="off"]')) return;
      sfx.cue('ui-hover');
    };
    const onOut = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.(INTERACTIVE) ?? null;
      if (el === lastHover) lastHover = null;
    };
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.(INTERACTIVE) ?? null;
      if (!el || (el as HTMLButtonElement).disabled || el.closest('[data-sfx="off"]')) return;
      sfx.cue('ui-select');
    };
    const stopReveal = installReveal();
    document.addEventListener('pointerover', onOver, { passive: true });
    document.addEventListener('pointerout', onOut, { passive: true });
    document.addEventListener('click', onClick, { capture: true, passive: true });
    return () => {
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerout', onOut);
      document.removeEventListener('click', onClick, { capture: true } as EventListenerOptions);
      stopReveal();
    };
  }, []);
}

/** Ask for an ambience bed while a component is mounted (null = none). */
export function useAmbience(name: Ambience | null): void {
  useEffect(() => {
    sfx.setAmbience(name);
  }, [name]);
  useEffect(() => () => sfx.setAmbience(null), []);
}

export function UiSounds(): null {
  useUiSounds();
  return null;
}

/** Mute / unmute toggle (equaliser bars). Works everywhere, state is shared. */
export function SoundToggle({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  const { pref } = useSoundState();
  return (
    <button
      type="button"
      className={`cine-sound ${pref ? 'is-on' : ''} ${className}`}
      onClick={() => {
        sfx.setEnabled(!pref);
        if (!pref) sfx.cue('ui-select');
      }}
      aria-pressed={pref}
      aria-label={pref ? t('cine.sound.mute') : t('cine.sound.unmute')}
      title={pref ? t('cine.sound.mute') : t('cine.sound.unmute')}
      data-sfx="off"
      data-testid="sound-toggle"
    >
      <span className="cine-sound-bars" aria-hidden="true"><i /><i /><i /><i /></span>
      {!pref && <span className="cine-sound-x" aria-hidden="true" />}
    </button>
  );
}

export default SoundToggle;
