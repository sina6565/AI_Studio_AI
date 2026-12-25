import React, { useEffect, useMemo, useRef, useState } from 'react';
import TouchableOpacity from '../sound/SoundTouchableOpacity';
import { sound } from '../sound/sounds';
import { createAudioPlayer } from 'expo-audio';
import {
  ActivityIndicator,
  Animated,
  Image,
  Linking,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import StagePills from './StagePills';
import { V2_STAGES, stageIndex } from '../v2Stages';
import api, {
  CREATE_PROMPT_LIMITS,
  VIDEO_PROVIDER_NAMES,
  hasHealthyProvider,
  isProviderUnavailable,
  type Asset3DCapabilities,
  type SpeechClip,
  type VoiceInfo,
} from '../services/api';
import {
  ASSET_HEIGHTS,
  CHARACTER_STYLES,
  CREATOR_MODES,
  MUSIC_SECONDS,
  SFX_KINDS,
  VIDEO_ASPECTS,
  VIDEO_SECONDS,
  characterFigurePrompt,
  characterPortraitPrompt,
  characterVoiceLine,
  formatBytes,
  resolveMode,
  sfxPrompt,
  videoKeyframePrompt,
  type AssetHeight,
  type CharacterStyle,
  type CreatorWorldId,
  type SfxKind,
  type VideoAspect,
} from '../creators';
import { useJobWatcher, type WatchedJob } from '../hooks/useJobWatcher';
import { extractErrorMessage } from '../utils/errors';
import { AdGateCancelled, adGateErrorCode, adGateRequired, watchGateAd } from '../adGate';
import { FREE_FEATURE_CREDITS } from '../monetization';
import type { WorldDef } from '../worlds';
import { colors } from '../theme';

const PERSIAN_SCRIPT = /[\u0600-\u06FF]/;
const langOf = (text: string): 'en' | 'fa' => (PERSIAN_SCRIPT.test(text) ? 'fa' : 'en');

/** What a capability needs that this server does not host yet. */
type Missing = 'gpu-video' | 'gpu-3d' | 'gpu-rig' | 'tts' | null;

interface Props {
  world: WorldDef & { id: CreatorWorldId };
  authenticated: boolean;
  initialPrompt?: string;
  initialMode?: string;
  /** Signed out: keep the idea on the route and open Auth. */
  onNeedAuth: (prompt: string, mode: string) => void;
  onOpenJobs: () => void;
  /** CHARACTER: the 3D figure is Plus-only (owner rule 2026-12-23); true when this user lacks it. */
  figureLocked?: boolean;
  /** Open the reward hall (earn credits by watching ads). */
  onEarn?: () => void;
}

/**
 * The working creator for the Video, Audio, Character and 3D worlds, wired to
 * the backend that exists today:
 *  - Video: text → video job (only when a video model is hosted; otherwise an
 *    honest "needs a GPU provider" state) and a storyboard keyframe that works
 *    now through the free image route.
 *  - Audio: music and sound effects from the free SINA procedural audio
 *    engine, and spoken voice through /tts/synthesize.
 *  - Character: concept portrait (image), a 3D figure (GLB) and a voice line.
 *  - 3D: one-prompt GLB (free procedural, or the GPU worker when it is on).
 * Never shows a fake result: everything on screen comes back from the API.
 */
export default function WorldCreator({ world, authenticated, initialPrompt, initialMode, onNeedAuth, onOpenJobs, figureLocked = false, onEarn }: Props) {
  const { t, i18n } = useTranslation();
  const isPersian = i18n.language?.startsWith('fa');
  const rtl = isPersian ? styles.rtlText : null;
  const [mode, setMode] = useState(() => resolveMode(world.id, initialMode));
  const [prompt, setPrompt] = useState(initialPrompt ?? '');
  const [name, setName] = useState('');
  const [style, setStyle] = useState<CharacterStyle>('painted');
  const [aspect, setAspect] = useState<VideoAspect>('wide');
  const [seconds, setSeconds] = useState<number>(world.id === 'video' ? 6 : 30);
  const [sfx, setSfx] = useState<SfxKind>('explosion');
  const [height, setHeight] = useState<AssetHeight>('auto');
  const [voiceId, setVoiceId] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState<Missing>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobKind, setJobKind] = useState<'image' | 'video' | 'audio' | 'asset'>('image');
  const [clip, setClip] = useState<SpeechClip | null>(null);
  // VIDEO: one rewarded ad before each video (server-verified). null = unknown yet.
  const [adNeeded, setAdNeeded] = useState<boolean | null>(null);
  const [testAdLeft, setTestAdLeft] = useState<number | null>(null);
  const testAdDone = useRef<((ok: boolean) => void) | null>(null);

  // What the server can do right now (public endpoints, so signed-out users see it too).
  const [videoReady, setVideoReady] = useState<boolean | null>(null);
  const [caps3d, setCaps3d] = useState<Asset3DCapabilities | null>(null);
  const [voices, setVoices] = useState<VoiceInfo[] | null>(null);

  useEffect(() => {
    if (world.id !== 'video' || !authenticated) return undefined;
    let cancelled = false;
    adGateRequired('video_generation').then((need) => {
      if (!cancelled) setAdNeeded(need);
    }, () => undefined);
    return () => {
      cancelled = true;
    };
  }, [world.id, authenticated]);

  // Development test ad for the video gate: a visible countdown that must run out.
  useEffect(() => {
    if (testAdLeft === null) return undefined;
    const id = setTimeout(() => {
      if (testAdLeft <= 1) {
        testAdDone.current?.(true);
        testAdDone.current = null;
        setTestAdLeft(null);
      } else {
        setTestAdLeft(testAdLeft - 1);
      }
    }, 1000);
    return () => clearTimeout(id);
  }, [testAdLeft]);
  const runTestAd = (secs: number) => new Promise<boolean>((resolve) => {
    testAdDone.current = resolve;
    setTestAdLeft(secs);
  });
  const skipTestAd = () => {
    testAdDone.current?.(false);
    testAdDone.current = null;
    setTestAdLeft(null);
  };

  useEffect(() => {
    let cancelled = false;
    if (world.id === 'video' && typeof api.getServerProviders === 'function') {
      api.getServerProviders().then((p) => {
        if (!cancelled) setVideoReady(p ? hasHealthyProvider(p, VIDEO_PROVIDER_NAMES) : false);
      });
    }
    if ((world.id === 'threeD' || world.id === 'character') && authenticated && typeof api.getAsset3DCapabilities === 'function') {
      api.getAsset3DCapabilities().then((c) => {
        if (!cancelled) setCaps3d(c);
      });
    }
    if ((world.id === 'audio' || world.id === 'character') && typeof api.getVoices === 'function') {
      api.getVoices().then((v) => {
        if (!cancelled) setVoices(v ? v.voices : []);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [world.id, authenticated]);

  const watched = useJobWatcher(jobId);
  const gpu3dOn = Boolean(caps3d?.gpuWorker?.enabled && caps3d.gpuWorker.healthy);
  const enabledVoices = useMemo(() => (voices ?? []).filter((v) => v.enabled), [voices]);

  const trimmed = prompt.trim();
  const limits =
    world.id === 'video' ? CREATE_PROMPT_LIMITS.video
      : world.id === 'audio' ? (mode === 'voice' ? CREATE_PROMPT_LIMITS.speech : CREATE_PROMPT_LIMITS.audio)
        : world.id === 'threeD' ? CREATE_PROMPT_LIMITS.asset3d
          : CREATE_PROMPT_LIMITS.image;
  const needsPrompt = !(world.id === 'audio' && mode === 'sfx');
  const longEnough = !needsPrompt || trimmed.length >= limits.min;

  // Blocked before sending: the capability is known to be off on this server.
  const blocked: Missing =
    world.id === 'video' && mode === 'video' && videoReady === false ? 'gpu-video'
      : world.id === 'threeD' && mode === 'gpu' && caps3d && !gpu3dOn ? 'gpu-3d'
        : null;

  const reset = () => {
    setJobId(null);
    setClip(null);
    setError('');
    setMissing(null);
  };

  const changeMode = (next: string) => {
    setMode(next);
    reset();
  };

  const fail = (err: unknown, need: Missing) => {
    if (isProviderUnavailable(err)) setMissing(need);
    else setError(extractErrorMessage(err));
  };

  const submit = async () => {
    if (!longEnough || busy || blocked) return;
    if (!authenticated) {
      onNeedAuth(trimmed, mode);
      return;
    }
    setBusy(true);
    reset();
    const lang = isPersian ? 'fa' : 'en';
    try {
      if (world.id === 'video') {
        if (mode === 'video') {
          // Owner rule 2026-12-23: a rewarded ad before each video (the server checks the token).
          let adGateToken: string | null = null;
          if (adNeeded !== false && (adNeeded === true || (await adGateRequired('video_generation')))) {
            try {
              adGateToken = await watchGateAd('video_generation', runTestAd);
            } catch (e) {
              setError(t(e instanceof AdGateCancelled ? `create.adGate.${e.reason}` : 'create.adGate.noAd'));
              return;
            }
          }
          const req = { prompt: trimmed, duration: seconds, resolution: VIDEO_ASPECTS[aspect].resolution };
          const job = await api.createVideo(adGateToken ? { ...req, adGateToken } : req);
          setJobKind('video');
          setJobId(job.jobId);
        } else {
          const job = await api.createImage({ prompt: videoKeyframePrompt(trimmed), size: VIDEO_ASPECTS[aspect].image });
          setJobKind('image');
          setJobId(job.jobId);
        }
      } else if (world.id === 'audio') {
        if (mode === 'voice') {
          const spoken = await api.synthesizeSpeech(trimmed, { voice: voiceId || undefined, language: langOf(trimmed) });
          setClip(spoken);
        } else {
          const text = mode === 'sfx' ? sfxPrompt(sfx, lang, trimmed) : trimmed;
          const job = await api.createAudio({ prompt: text, duration: mode === 'sfx' ? undefined : seconds });
          setJobKind('audio');
          setJobId(job.jobId);
        }
      } else if (world.id === 'character') {
        const brief = { name, concept: trimmed, style };
        if (mode === 'portrait') {
          const job = await api.createImage({ prompt: characterPortraitPrompt(brief), size: '768x1024' });
          setJobKind('image');
          setJobId(job.jobId);
        } else if (mode === 'figure') {
          if (figureLocked) {
            setError(t('plus.features.character_3d.title'));
            return;
          }
          const job = await api.createAsset3D({ prompt: characterFigurePrompt(brief), mode: 'auto', heightM: 1.8, purpose: 'character' });
          setJobKind('asset');
          setJobId(job.jobId);
        } else {
          const spoken = await api.synthesizeSpeech(characterVoiceLine(brief, langOf(trimmed + name)), { language: langOf(trimmed + name) });
          setClip(spoken);
        }
      } else {
        const job = await api.createAsset3D({
          prompt: trimmed,
          mode: mode as 'auto' | 'procedural' | 'gpu',
          heightM: ASSET_HEIGHTS[height],
        });
        setJobKind('asset');
        setJobId(job.jobId);
      }
    } catch (err) {
      const gateCode = adGateErrorCode(err);
      if (gateCode) {
        setError(t(`create.adGate.errors.${gateCode}`));
        return;
      }
      const need: Missing =
        world.id === 'video' && mode === 'video' ? 'gpu-video'
          : mode === 'voice' ? 'tts'
            : world.id === 'threeD' && mode === 'gpu' ? 'gpu-3d'
              : null;
      if (need) fail(err, need);
      else setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const chip = (id: string, label: string, selected: boolean, onPress: () => void, testID?: string) => (
    <TouchableOpacity
      key={id}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && { borderColor: world.light, backgroundColor: 'rgba(255,255,255,0.08)' }]}
    >
      <Text style={[styles.chipText, selected && { color: world.light }]}>{label}</Text>
    </TouchableOpacity>
  );

  // Chips wrap onto more lines instead of scrolling sideways, so none is ever hidden (both directions).
  const chips = (children: React.ReactNode, testID?: string) => (
    <View style={[styles.chips, isPersian && styles.rowRtl]} testID={testID}>
      {children}
    </View>
  );

  const placeholder = t(`create.${world.id}.${mode}.placeholder`, { defaultValue: t(`create.${world.id}.placeholder`) });

  return (
    <View style={[styles.card, { borderTopColor: world.light }]} testID={`creator-${world.id}`}>
      <Text style={[styles.body, rtl]}>{t(`create.${world.id}.body`)}</Text>

      {/* what this server can do right now */}
      <StatusRow world={world.id} videoReady={videoReady} gpu3dOn={gpu3dOn} caps3d={caps3d} voices={voices} rtl={rtl} isPersian={Boolean(isPersian)} />

      <Text style={[styles.label, rtl]}>{t('create.modeLabel')}</Text>
      {chips(
        CREATOR_MODES[world.id].map((m) =>
          chip(m, t(`create.${world.id}.${m}.label`), mode === m, () => changeMode(m), `mode-${m}`),
        ),
        'creator-modes',
      )}
      {/* Promo v2: the build stages, lit from the job this screen is watching. */}
      <StagePills world={world.id} active={jobId ? stageIndex(watched?.status, watched?.percent, V2_STAGES[world.id].length) : 0} />
      <Text style={[styles.hint, rtl]}>{t(`create.${world.id}.${mode}.hint`)}</Text>

      {world.id === 'character' ? (
        <>
          <Text style={[styles.label, rtl]}>{t('create.character.nameLabel')}</Text>
          <TextInput
            testID="creator-name"
            value={name}
            onChangeText={setName}
            placeholder={t('create.character.namePlaceholder')}
            placeholderTextColor={colors.subtle}
            maxLength={40}
            style={[styles.inputLine, isPersian && styles.rtlInput]}
            accessibilityLabel={t('create.character.nameLabel')}
          />
        </>
      ) : null}

      {needsPrompt || world.id === 'audio' ? (
        <>
          <Text style={[styles.label, rtl]}>
            {mode === 'sfx' ? t('create.audio.sfx.extraLabel') : t(`create.${world.id}.promptLabel`, { defaultValue: t('builder.promptLabel') })}
          </Text>
          <TextInput
            testID="creator-prompt"
            value={prompt}
            onChangeText={setPrompt}
            placeholder={placeholder}
            placeholderTextColor={colors.subtle}
            multiline
            maxLength={limits.max}
            style={[styles.input, isPersian && styles.rtlInput, mode === 'sfx' && styles.inputShort]}
            accessibilityLabel={t('builder.promptLabel')}
          />
        </>
      ) : null}

      {/* per-mode options */}
      {world.id === 'video' ? (
        <>
          <Text style={[styles.label, rtl]}>{t('create.video.aspectLabel')}</Text>
          {chips((['wide', 'tall'] as VideoAspect[]).map((a) => chip(a, t(`create.video.aspect_${a}`), aspect === a, () => setAspect(a), `aspect-${a}`)))}
          {mode === 'video' ? (
            <>
              <Text style={[styles.label, rtl]}>{t('create.secondsLabel')}</Text>
              {chips(VIDEO_SECONDS.map((s) => chip(String(s), t('create.seconds', { count: s }), seconds === s, () => setSeconds(s), `seconds-${s}`)))}
            </>
          ) : null}
        </>
      ) : null}

      {world.id === 'audio' && mode === 'music' ? (
        <>
          <Text style={[styles.label, rtl]}>{t('create.secondsLabel')}</Text>
          {chips(MUSIC_SECONDS.map((s) => chip(String(s), t('create.seconds', { count: s }), seconds === s, () => setSeconds(s), `seconds-${s}`)))}
          <Text style={[styles.label, rtl]}>{t('create.ideasLabel')}</Text>
          {chips(
            asList(t('create.audio.music.ideas', { returnObjects: true })).map((idea, i) =>
              chip(`idea-${i}`, idea, false, () => setPrompt(idea), `idea-${i}`),
            ),
          )}
        </>
      ) : null}

      {world.id === 'audio' && mode === 'sfx' ? (
        <>
          <Text style={[styles.label, rtl]}>{t('create.audio.sfx.kindLabel')}</Text>
          {chips(SFX_KINDS.map((k) => chip(k, t(`create.audio.sfx.kinds.${k}`), sfx === k, () => setSfx(k), `sfx-${k}`)))}
        </>
      ) : null}

      {world.id === 'audio' && mode === 'voice' && enabledVoices.length > 0 ? (
        <>
          <Text style={[styles.label, rtl]}>{t('create.audio.voice.voiceLabel')}</Text>
          {chips([
            chip('auto', t('create.audio.voice.voiceAuto'), voiceId === '', () => setVoiceId(''), 'voice-auto'),
            ...enabledVoices.map((v) => chip(v.id, `${v.name} · ${v.language.toUpperCase()}`, voiceId === v.id, () => setVoiceId(v.id), `voice-${v.id}`)),
          ])}
        </>
      ) : null}

      {world.id === 'character' && mode !== 'voice' ? (
        <>
          <Text style={[styles.label, rtl]}>{t('create.character.styleLabel')}</Text>
          {chips(CHARACTER_STYLES.map((s) => chip(s, t(`create.character.styles.${s}`), style === s, () => setStyle(s), `style-${s}`)))}
        </>
      ) : null}

      {world.id === 'threeD' ? (
        <>
          <Text style={[styles.label, rtl]}>{t('create.threeD.heightLabel')}</Text>
          {chips((Object.keys(ASSET_HEIGHTS) as AssetHeight[]).map((h) => chip(h, t(`create.threeD.heights.${h}`), height === h, () => setHeight(h), `height-${h}`)))}
        </>
      ) : null}

      {error ? <Text style={[styles.error, rtl]} accessibilityRole="alert">{error}</Text> : null}

      {blocked || missing ? (
        <ProviderNeeded need={(blocked || missing) as Exclude<Missing, null>} rtl={rtl} color={world.light} onAlternative={
          (blocked || missing) === 'gpu-video' ? () => changeMode('keyframe')
            : (blocked || missing) === 'gpu-3d' ? () => changeMode('procedural')
              : undefined
        } />
      ) : null}

      <TouchableOpacity
        testID="creator-submit"
        accessibilityRole="button"
        accessibilityState={{ disabled: !longEnough || busy || Boolean(blocked), busy }}
        disabled={!longEnough || busy || Boolean(blocked)}
        onPress={submit}
        style={[styles.primary, (!longEnough || busy || blocked) && styles.disabled]}
      >
        {busy ? (
          <ActivityIndicator color="#1F1405" />
        ) : (
          <Text style={styles.primaryText}>
            {!authenticated ? t('builder.signInToBuild')
              : world.id === 'video' && mode === 'video' && adNeeded !== false ? t('create.adGate.watch')
                : t(`create.${world.id}.${mode}.submit`)}
          </Text>
        )}
      </TouchableOpacity>
      {needsPrompt && !longEnough ? (
        <Text style={[styles.counter, rtl]}>{t('builder.minChars', { count: limits.min })}</Text>
      ) : null}

      {testAdLeft !== null ? (
        <View style={styles.next} testID="adgate-testad" accessibilityLiveRegion="polite">
          <Text style={[styles.hint, rtl]}>{t('create.adGate.watching', { left: testAdLeft })}</Text>
          <TouchableOpacity accessibilityRole="button" onPress={skipTestAd} testID="adgate-skip">
            <Text style={[styles.hint, rtl]}>{t('create.adGate.skip')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {world.id === 'video' && mode === 'video' && authenticated ? (
        <Text style={[styles.hint, rtl]} testID="adgate-note">{adNeeded === false ? t('create.adGate.exempt') : t('create.adGate.lead')}</Text>
      ) : null}
      {world.id === 'character' && mode === 'figure' ? (
        <Text style={[styles.hint, rtl]} testID="figure-plus">{t('create.plusFigure')}</Text>
      ) : null}
      {creditKey(world.id, mode) ? (
        <TouchableOpacity accessibilityRole="link" onPress={onEarn} disabled={!onEarn} testID="credit-cost">
          <Text style={[styles.hint, rtl]}>
            {t('create.cost', { count: FREE_FEATURE_CREDITS[creditKey(world.id, mode)!] })} · {t('create.earn')}
          </Text>
        </TouchableOpacity>
      ) : null}

      {jobId ? <JobResult jobId={jobId} kind={jobKind} watched={watched} aspect={world.id === 'video' ? VIDEO_ASPECTS[aspect].ratio : jobKind === 'image' ? 3 / 4 : 1} color={world.light} rtl={rtl} onOpenJobs={onOpenJobs} onMissing={(m) => setMissing(m)} /> : null}
      {clip ? <ClipResult clip={clip} rtl={rtl} color={world.light} /> : null}

      {world.id === 'character' ? (
        <View style={styles.next} testID="character-rig">
          <Text style={[styles.nextTitle, rtl]}>{t('create.character.rigTitle')}</Text>
          <Text style={[styles.hint, rtl]}>{t('create.character.rigBody')}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** The job type (credit price) a creator mode runs, when it costs credits. */
function creditKey(world: CreatorWorldId, mode: string): string | null {
  if (world === 'video') return mode === 'video' ? 'video_generation' : 'image_generation';
  if (world === 'audio') return mode === 'voice' ? null : 'audio_generation';
  if (world === 'character') return mode === 'portrait' ? 'image_generation' : null; // figure = Plus, voice = free
  return 'asset_3d_generation';
}

function asList(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}

function StatusRow({
  world, videoReady, gpu3dOn, caps3d, voices, rtl, isPersian,
}: {
  isPersian: boolean;
  world: CreatorWorldId;
  videoReady: boolean | null;
  gpu3dOn: boolean;
  caps3d: Asset3DCapabilities | null;
  voices: VoiceInfo[] | null;
  rtl: object | null;
}) {
  const { t } = useTranslation();
  const pills: { key: string; on: boolean | null; text: string }[] = [];
  if (world === 'video') {
    pills.push({ key: 'video', on: videoReady, text: videoReady ? t('create.status.videoOn') : videoReady === false ? t('create.status.videoOff') : t('create.status.checking') });
    pills.push({ key: 'image', on: true, text: t('create.status.keyframeOn') });
  } else if (world === 'audio') {
    pills.push({ key: 'music', on: true, text: t('create.status.musicOn') });
    const anyVoice = voices ? voices.some((v) => v.enabled) : null;
    pills.push({ key: 'voice', on: anyVoice, text: anyVoice ? t('create.status.voiceOn') : anyVoice === false ? t('create.status.voiceOff') : t('create.status.checking') });
  } else if (world === 'threeD') {
    pills.push({ key: 'procedural', on: true, text: t('create.status.proceduralOn') });
    pills.push({ key: 'gpu', on: caps3d ? gpu3dOn : null, text: caps3d ? (gpu3dOn ? t('create.status.gpu3dOn') : t('create.status.gpu3dOff')) : t('create.status.gpu3dUnknown') });
  } else {
    pills.push({ key: 'portrait', on: true, text: t('create.status.portraitOn') });
    pills.push({ key: 'rig', on: false, text: t('create.status.rigOff') });
  }
  return (
    <View style={[styles.status, isPersian && styles.rowRtl]} testID="creator-status">
      {pills.map((p) => (
        <View key={p.key} style={[styles.pill, isPersian && styles.rowRtl]} testID={`status-${p.key}-${p.on === null ? 'unknown' : p.on ? 'on' : 'off'}`}>
          <View style={[styles.dot, { backgroundColor: p.on === null ? colors.subtle : p.on ? colors.success : colors.warning }]} />
          <Text style={[styles.pillText, rtl]}>{p.text}</Text>
        </View>
      ))}
    </View>
  );
}

function ProviderNeeded({ need, rtl, color, onAlternative }: { need: Exclude<Missing, null>; rtl: object | null; color: string; onAlternative?: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.needs, { borderColor: color }]} testID={`needs-${need}`}>
      <Text style={[styles.needsBadge, { color }]}>{t('create.needs.badge')}</Text>
      <Text style={[styles.needsTitle, rtl]}>{t(`create.needs.${need}.title`)}</Text>
      <Text style={[styles.hint, rtl]}>{t(`create.needs.${need}.body`)}</Text>
      {onAlternative ? (
        <TouchableOpacity accessibilityRole="button" onPress={onAlternative} style={styles.secondary} testID="needs-alternative">
          <Text style={styles.secondaryText}>{t(`create.needs.${need}.alternative`)}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function ProgressBar({ percent, color }: { percent: number; color: string }) {
  const [value] = useState(() => new Animated.Value(percent));
  useEffect(() => {
    Animated.timing(value, { toValue: percent, duration: 400, useNativeDriver: false }).start();
  }, [percent, value]);
  return (
    <View style={styles.track}>
      <Animated.View
        style={[styles.fill, { backgroundColor: color, width: value.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }) }]}
      />
    </View>
  );
}

function JobResult({
  jobId, kind, watched, aspect, color, rtl, onOpenJobs, onMissing,
}: {
  jobId: string;
  kind: 'image' | 'video' | 'audio' | 'asset';
  watched: WatchedJob | null;
  aspect: number;
  color: string;
  rtl: object | null;
  onOpenJobs: () => void;
  onMissing: (m: Missing) => void;
}) {
  const { t } = useTranslation();
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState('');
  const status = watched?.status ?? 'queued';
  const done = status === 'completed';
  const failed = status === 'failed' || status === 'cancelled';
  const meta = (watched?.metadata ?? {}) as Record<string, any>;

  useEffect(() => {
    if (failed && kind === 'video' && /no provider|provider not found|gpu/i.test(watched?.error ?? '')) onMissing('gpu-video');
  }, [failed, kind, watched?.error, onMissing]);

  const openGlb = async () => {
    setOpening(true);
    setOpenError('');
    try {
      const link = await api.getAsset3DDownload(jobId);
      await Linking.openURL(link.url);
    } catch (err) {
      setOpenError(extractErrorMessage(err));
    } finally {
      setOpening(false);
    }
  };

  const isImage = done && watched?.url && (watched.format?.startsWith('image/') || /^data:image\//.test(watched.url) || kind === 'image');
  const isVideo = done && watched?.url && kind === 'video';
  const isAudio = done && kind === 'audio';
  const isAsset = done && kind === 'asset';

  return (
    <View style={[styles.result, { borderColor: color }]} testID="creator-job">
      <Text style={[styles.resultTitle, rtl]}>
        {done ? t('create.job.done') : failed ? t('create.job.failed') : t('create.job.running')}
      </Text>
      {!done && !failed ? (
        <>
          <ProgressBar percent={Math.max(4, watched?.percent ?? 0)} color={color} />
          <Text style={[styles.hint, rtl]}>
            {watched?.stage ? t('create.job.stage', { stage: watched.stage.replace(/_/g, ' ') }) : t('create.job.queued')}
            {watched?.stale ? ` · ${t('create.job.stale')}` : ''}
          </Text>
        </>
      ) : null}
      {failed && watched?.error ? <Text style={[styles.error, rtl]}>{watched.error}</Text> : null}

      {isImage && watched?.url ? (
        <Image testID="creator-image" source={{ uri: watched.url }} style={[styles.preview, { aspectRatio: aspect }]} resizeMode="cover" />
      ) : null}
      {isVideo && watched?.url ? (
        <TouchableOpacity accessibilityRole="link" style={styles.primary} onPress={() => Linking.openURL(watched.url as string)}>
          <Text style={styles.primaryText}>{t('create.job.openVideo')}</Text>
        </TouchableOpacity>
      ) : null}
      {isAudio ? (
        <View testID="creator-audio">
          <Text style={[styles.meta, rtl]}>
            {meta.kind === 'sfx'
              ? t('create.job.sfxReady', { kind: String(meta.sfx ?? '') })
              : t('create.job.musicReady', { mood: String(meta.mood ?? ''), bpm: String(meta.bpm ?? '') })}
          </Text>
          <Text style={[styles.hint, rtl]}>{t('create.job.audioWhere')}</Text>
          {watched?.url ? <AudioPlayback source={watched.url} rtl={rtl} /> : null}
        </View>
      ) : null}
      {isAsset ? (
        <View testID="creator-asset">
          <Text style={[styles.meta, rtl]}>
            {t('create.job.assetReady', {
              kind: String(meta.plan?.kind ?? ''),
              tris: String(meta.stats?.triangles ?? meta.stats?.triangleCount ?? '—'),
              mode: String(meta.mode ?? ''),
            })}
          </Text>
          <TouchableOpacity accessibilityRole="button" style={styles.primary} onPress={openGlb} disabled={opening} testID="open-glb">
            {opening ? <ActivityIndicator color="#1F1405" /> : <Text style={styles.primaryText}>{t('create.job.openGlb')}</Text>}
          </TouchableOpacity>
          {openError ? <Text style={[styles.error, rtl]}>{openError}</Text> : null}
        </View>
      ) : null}

      <TouchableOpacity accessibilityRole="button" style={styles.secondary} onPress={onOpenJobs}>
        <Text style={styles.secondaryText}>{t('builder.openJobs')}</Text>
      </TouchableOpacity>
    </View>
  );
}

function ClipResult({ clip, rtl, color }: { clip: SpeechClip; rtl: object | null; color: string }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.result, { borderColor: color }]} testID="creator-clip">
      <Text style={[styles.resultTitle, rtl]}>{t('create.job.voiceReady')}</Text>
      <Text style={[styles.meta, rtl]}>
        {t('create.job.voiceMeta', { provider: clip.provider, voice: clip.voice || '—', size: formatBytes(clip.size), ms: clip.latencyMs })}
      </Text>
      <Text style={[styles.hint, rtl]}>{t('create.job.audioWhere')}</Text>
      <AudioPlayback source={clip.url} rtl={rtl} />
    </View>
  );
}

function AudioPlayback({ source, rtl }: { source: string; rtl: object | null }) {
  const { t } = useTranslation();
  const playerRef = useRef<ReturnType<typeof createAudioPlayer> | null>(null);
  const [playingSource, setPlayingSource] = useState<string | null>(null);
  const playing = playingSource === source;

  useEffect(() => {
    const player = createAudioPlayer(source);
    playerRef.current = player;
    return () => {
      player.pause();
      player.remove();
      sound.resumeAmbience();
      if (playerRef.current === player) playerRef.current = null;
    };
  }, [source]);

  const toggle = () => {
    const player = playerRef.current;
    if (!player) return;
    if (playing) {
      player.pause();
      sound.resumeAmbience();
      setPlayingSource(null);
    } else {
      sound.pauseAmbience();
      player.play();
      setPlayingSource(source);
    }
  };

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={t(playing ? 'create.job.audioPause' : 'create.job.audioPlay')}
      testID={playing ? 'audio-pause' : 'audio-play'}
      onPress={toggle}
      style={styles.primary}
    >
      <Text style={[styles.primaryText, rtl]}>
        {t(playing ? 'create.job.audioPause' : 'create.job.audioPlay')}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 22,
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderTopWidth: 2,
    borderColor: 'rgba(231, 189, 114, 0.38)',
    backgroundColor: 'rgba(8, 12, 26, 0.9)',
    shadowColor: '#FFB547',
    shadowOpacity: 0.2,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  body: { color: colors.muted, fontSize: 14, lineHeight: 22 },
  label: { color: colors.gold, fontSize: 11, fontWeight: '900', letterSpacing: 1.4, marginTop: 16, marginBottom: 8 },
  hint: { color: colors.subtle, fontSize: 12, lineHeight: 18, marginTop: 6 },
  input: {
    minHeight: 96,
    color: colors.text,
    fontSize: 15,
    lineHeight: 22,
    textAlignVertical: 'top',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  inputShort: { minHeight: 48 },
  inputLine: {
    minHeight: 44,
    color: colors.text,
    fontSize: 15,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  rtlInput: { textAlign: 'right', writingDirection: 'rtl' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 2 },
  rowRtl: { flexDirection: 'row-reverse' },
  chip: { minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' },
  chipText: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  counter: { color: colors.subtle, fontSize: 11, marginTop: 6, textAlign: 'center' },
  error: { color: colors.danger, marginTop: 10 },
  status: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  pillText: { color: colors.text, fontSize: 11, fontWeight: '700' },
  needs: { marginTop: 14, padding: 12, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', backgroundColor: 'rgba(245, 196, 107, 0.06)' },
  needsBadge: { fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  needsTitle: { color: colors.text, fontSize: 15, fontWeight: '800', marginTop: 4 },
  primary: {
    marginTop: 14,
    minHeight: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.gold,
    borderWidth: 1,
    borderColor: '#FFE2A3',
    shadowColor: '#FFB547',
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  primaryText: { color: '#1F1405', fontSize: 15, fontWeight: '900' },
  disabled: { opacity: 0.45 },
  secondary: { marginTop: 8, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: colors.primary, fontSize: 14, fontWeight: '700' },
  result: { marginTop: 16, padding: 12, borderRadius: 14, borderWidth: 1, backgroundColor: 'rgba(255,255,255,0.03)' },
  resultTitle: { color: colors.text, fontSize: 16, fontWeight: '900', marginBottom: 8 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)' },
  fill: { height: 8, borderRadius: 4 },
  preview: { width: '100%', borderRadius: 12, marginTop: 6, backgroundColor: colors.background },
  meta: { color: colors.text, fontSize: 14, fontWeight: '700', marginTop: 2 },
  next: { marginTop: 16, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed' },
  nextTitle: { color: colors.muted, fontSize: 13, fontWeight: '800' },
  rtlText: { writingDirection: 'rtl', textAlign: 'right', letterSpacing: 0 },
});
