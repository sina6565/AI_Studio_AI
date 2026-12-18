import React, { useContext, useEffect, useMemo, useState } from 'react';
import TouchableOpacity from '../sound/SoundTouchableOpacity';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  TouchableOpacity as NativeTouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { NavigationContext, useIsFocused } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useMotionAllowed } from '../hooks/useMotionAllowed';
import { colors } from '../theme';
import { sound, type AmbientTrack } from '../sound/sounds';
import { litSegments, sectionIdentity, type SectionId, type SectionIdentity } from '../sections';
import CosmosBackdrop from './CosmosBackdrop';
import SectionAtmosphere from './SectionAtmosphere';

/**
 * The mobile cinematic section kit, mirroring the web kit: a section screen
 * that plays an entry gate each time it gains focus (iris ring + sector code),
 * its own weather, a level-card hero with HUD brackets, game-menu panels,
 * command buttons and a cinematic loader in place of spinners.
 */

/** Four HUD corner brackets inside the parent (absolute). */
export function HudCorners({ color, size = 16, inset = 8 }: { color: string; size?: number; inset?: number }) {
  const base = { position: 'absolute' as const, width: size, height: size, borderColor: color };
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[base, { top: inset, start: inset, borderTopWidth: 2, borderStartWidth: 2 }]} />
      <View style={[base, { top: inset, end: inset, borderTopWidth: 2, borderEndWidth: 2 }]} />
      <View style={[base, { bottom: inset, start: inset, borderBottomWidth: 2, borderStartWidth: 2 }]} />
      <View style={[base, { bottom: inset, end: inset, borderBottomWidth: 2, borderEndWidth: 2 }]} />
    </View>
  );
}

/** Sector chip ("S-09 · MISSION CONTROL"). */
export function SectorCode({ id, compact }: { id: SectionIdentity; compact?: boolean }) {
  return (
    <View style={[styles.code, { borderColor: `${id.color}88`, backgroundColor: `${id.color}1F` }]}>
      <Text style={[styles.codeText, { color: id.light }]} numberOfLines={1}>
        {compact ? id.code : `${id.code} · ${id.label}`}
      </Text>
    </View>
  );
}

function useFocusCount(): number {
  const nav = useContext(NavigationContext);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!nav) return undefined;
    return nav.addListener('focus', () => setN((v) => v + 1));
  }, [nav]);
  return n;
}

/**
 * A screen as a level: cosmos backdrop tinted in the section colour, its
 * weather, and an entry gate on every focus. Content never waits for the
 * gate (it only fades over the top) and nothing animates for reduced motion.
 */
export function SectionScreen({ section, children, style }: { section: SectionId; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const focused = useIsFocused();
  const ambience: AmbientTrack = section === 'studio' || section === 'audio' || section === 'character' || section === 'threeD'
    ? 'studio'
    : section === 'game' || section === 'video'
      ? 'home'
      : 'workspace';
  useEffect(() => {
    if (focused) sound.setAmbience(ambience);
  }, [ambience, focused]);
  const { t } = useTranslation();
  const id = useMemo(() => sectionIdentity(section), [section]);
  const motion = useMotionAllowed();
  const focusCount = useFocusCount();
  const [gate] = useState(() => new Animated.Value(motion ? 1 : 0));
  const [enter] = useState(() => new Animated.Value(motion ? 0 : 1));
  const [height, setHeight] = useState(800);

  useEffect(() => {
    if (!motion) {
      gate.setValue(0);
      enter.setValue(1);
      return undefined;
    }
    gate.setValue(1);
    enter.setValue(0);
    const anim = Animated.parallel([
      Animated.timing(gate, { toValue: 0, duration: 900, easing: Easing.bezier(0.7, 0, 0.2, 1), useNativeDriver: true }),
      Animated.timing(enter, { toValue: 1, duration: 750, delay: 150, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [enter, focusCount, gate, motion]);

  const ringScale = gate.interpolate({ inputRange: [0, 1], outputRange: [9, 0.2] });
  const ringOpacity = gate.interpolate({ inputRange: [0, 0.3, 0.8, 1], outputRange: [0, 0.8, 0.9, 0] });
  const titleOpacity = gate.interpolate({ inputRange: [0, 0.35, 0.75, 1], outputRange: [0, 1, 1, 0] });
  const contentStyle = {
    opacity: enter,
    transform: [{ scale: enter.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1] }) }, { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
  };

  return (
    <View style={[styles.screen, style]} onLayout={(e) => setHeight(e.nativeEvent.layout.height)} testID={`section-${section}`}>
      <CosmosBackdrop tint={id.color} />
      <SectionAtmosphere weather={id.weather} color={id.color} light={id.light} height={height} intensity={0.5} seed={id.code.length * 11} testID={`section-weather-${id.weather}`} />
      <Animated.View style={[styles.fill, contentStyle]}>{children}</Animated.View>
      {motion ? (
        <Animated.View pointerEvents="none" style={[styles.gate, { opacity: gate }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="section-gate">
          <Animated.View style={[styles.gateRing, { borderColor: id.light, shadowColor: id.color, opacity: ringOpacity, transform: [{ scale: ringScale }] }]} />
          <Animated.View style={[styles.gateTitle, { opacity: titleOpacity }]}>
            <Text style={[styles.gateCode, { color: id.light }]}>{`${id.code} · ${id.label}`}</Text>
            <Text style={styles.gateName}>{t(`cine.sections.${section}`, { defaultValue: id.label })}</Text>
          </Animated.View>
          <View style={[styles.gateScan, { backgroundColor: id.light, shadowColor: id.color }]} />
        </Animated.View>
      ) : null}
    </View>
  );
}

/** Level-card hero: HUD brackets, sector code, ONLINE beacon, title, lead, stat chips. */
export function SectionHero({ section, title, lead, eyebrow, stats, children }: {
  section: SectionId;
  title: string;
  lead?: string;
  eyebrow?: string;
  stats?: { label: string; value: string | number }[];
  children?: React.ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const rtl = i18n.language.startsWith('fa');
  const id = sectionIdentity(section);
  const rtlText = rtl ? styles.rtl : null;
  return (
    <View style={[styles.hero, { borderColor: `${id.color}66`, shadowColor: id.color }]} testID={`section-hero-${section}`}>
      <View pointerEvents="none" style={[styles.heroGlow, { backgroundColor: id.color }]} />
      <View pointerEvents="none" style={[styles.heroGlowB, { backgroundColor: id.light }]} />
      <HudCorners color={id.light} />
      <View style={[styles.heroTop, rtl && styles.rowReverse]}>
        <SectorCode id={id} />
        <View style={styles.online}>
          <View style={styles.onlineDot} />
          <Text style={styles.onlineText}>{t('cine.online')}</Text>
        </View>
      </View>
      {eyebrow ? <Text style={[styles.heroEyebrow, { color: id.light }, rtlText]}>{eyebrow}</Text> : null}
      <Text style={[styles.heroTitle, { textShadowColor: id.color }, rtlText]} accessibilityRole="header">{title}</Text>
      {lead ? <Text style={[styles.heroLead, rtlText]}>{lead}</Text> : null}
      {stats && stats.length ? (
        <View style={[styles.stats, rtl && styles.rowReverse]}>
          {stats.map((s) => (
            <View key={s.label} style={[styles.stat, { borderStartColor: id.color }]}>
              <Text style={styles.statLabel}>{s.label}</Text>
              <Text style={styles.statValue}>{s.value}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** Game-menu panel with a lit top edge and an optional code + title. */
export function GamePanel({ section, code, title, children, style, testID }: {
  section: SectionId;
  code?: string;
  title?: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { i18n } = useTranslation();
  const rtl = i18n.language.startsWith('fa');
  const id = sectionIdentity(section);
  return (
    <View style={[styles.panel, { borderColor: `${id.color}55` }, style]} testID={testID}>
      <View pointerEvents="none" style={[styles.panelEdge, { backgroundColor: id.color }, rtl ? { end: 14 } : { start: 14 }]} />
      {code || title ? (
        <View style={[styles.panelHead, rtl && styles.rowReverse]}>
          {code ? <Text style={[styles.panelCode, { color: id.light, borderColor: `${id.color}66`, backgroundColor: `${id.color}1A` }]}>{code}</Text> : null}
          {title ? <Text style={[styles.panelTitle, rtl && styles.rtl]}>{title}</Text> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** Angular command button (primary or ghost). */
export function CommandButton({ section, label, onPress, ghost, disabled, testID, accessibilityLabel }: {
  section: SectionId;
  label: string;
  onPress: () => void;
  ghost?: boolean;
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const id = sectionIdentity(section);
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={() => { sound.play('click'); onPress(); }}
      testID={testID}
      style={[styles.cmd, ghost ? { borderColor: `${id.color}AA`, backgroundColor: `${id.color}14` } : { backgroundColor: id.color, borderColor: id.light, shadowColor: id.color }, disabled && styles.disabled]}
    >
      <Text style={[styles.cmdText, { color: ghost ? id.light : '#120A02' }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const SEGMENTS = 12;

/** Cinematic loader: spinning reticle, sector readout, charging energy bar. */
export function CineLoader({ section, label, progress, inline, testID }: { section: SectionId; label?: string; progress?: number; inline?: boolean; testID?: string }) {
  const { t } = useTranslation();
  const id = sectionIdentity(section);
  const motion = useMotionAllowed();
  const [spin] = useState(() => new Animated.Value(0));
  const [sweep] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!motion) return undefined;
    const a = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 1100, easing: Easing.linear, useNativeDriver: true }));
    const b = Animated.loop(Animated.timing(sweep, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: true }));
    a.start();
    b.start();
    return () => { a.stop(); b.stop(); };
  }, [motion, spin, sweep]);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const lit = litSegments(SEGMENTS, progress);
  const text = label ?? t('cine.loading');
  return (
    <View style={[inline ? styles.loaderInline : styles.loader]} accessibilityRole="progressbar" accessibilityLabel={text} accessibilityState={{ busy: true }} testID={testID ?? 'cine-loader'}>
      <Animated.View style={[inline ? styles.reticleSm : styles.reticle, { borderTopColor: id.light, borderEndColor: id.color, transform: [{ rotate }] }]} />
      <View style={inline ? styles.loaderCopyInline : styles.loaderCopy}>
        {!inline ? <Text style={[styles.loaderCode, { color: id.light }]}>{`${id.code} · ${id.label}`}</Text> : null}
        <Text style={[styles.loaderText, inline && { color: id.light, fontSize: 12 }]}>{text}</Text>
        {!inline ? (
          <View style={styles.bar}>
            {Array.from({ length: SEGMENTS }, (_, i) => {
              const on = lit >= 0 ? i < lit : null;
              const opacity = on === null
                ? sweep.interpolate({ inputRange: [0, Math.max(0.001, i / SEGMENTS), Math.min(1, i / SEGMENTS + 0.25), 1], outputRange: [0.15, 0.15, 1, 0.15] })
                : on ? 1 : 0.15;
              return <Animated.View key={i} style={[styles.seg, { backgroundColor: id.light, opacity }]} />;
            })}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  rtl: { textAlign: 'right', writingDirection: 'rtl' },
  rowReverse: { flexDirection: 'row-reverse' },
  code: { borderWidth: 1, paddingHorizontal: 8, paddingVertical: 4, alignSelf: 'flex-start' },
  codeText: { fontSize: 9, fontWeight: '900', letterSpacing: 2.2 },
  gate: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#02030A', alignItems: 'center', justifyContent: 'center' },
  gateRing: { position: 'absolute', width: 90, height: 90, borderRadius: 45, borderWidth: 2, shadowOpacity: 1, shadowRadius: 18, shadowOffset: { width: 0, height: 0 } },
  gateTitle: { alignItems: 'center' },
  gateCode: { fontSize: 10, fontWeight: '900', letterSpacing: 3.2 },
  gateName: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', marginTop: 6, letterSpacing: 1 },
  gateScan: { position: 'absolute', left: 0, right: 0, top: '50%', height: 2, opacity: 0.6, shadowOpacity: 1, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
  hero: { overflow: 'hidden', padding: 20, paddingTop: 22, borderWidth: 1, backgroundColor: 'rgba(6, 9, 26, 0.86)', marginBottom: 16, shadowOpacity: 0.35, shadowRadius: 22, shadowOffset: { width: 0, height: 0 } },
  heroGlow: { position: 'absolute', width: 240, height: 240, borderRadius: 120, end: -90, top: -70, opacity: 0.22 },
  heroGlowB: { position: 'absolute', width: 140, height: 140, borderRadius: 70, end: 10, bottom: -80, opacity: 0.1 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  online: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  onlineDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.success },
  onlineText: { color: '#CFF5DA', fontSize: 9, fontWeight: '800', letterSpacing: 1.4 },
  heroEyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4, marginBottom: 4 },
  heroTitle: { color: '#FFFFFF', fontSize: 28, lineHeight: 36, fontWeight: '900', textShadowRadius: 16, textShadowOffset: { width: 0, height: 0 } },
  heroLead: { color: 'rgba(246, 240, 226, 0.86)', fontSize: 13, lineHeight: 20, marginTop: 6 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  stat: { paddingHorizontal: 10, paddingVertical: 6, backgroundColor: 'rgba(0,0,0,0.45)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', borderStartWidth: 3 },
  statLabel: { color: colors.muted, fontSize: 9, fontWeight: '700', letterSpacing: 1 },
  statValue: { color: '#FFFFFF', fontSize: 18, fontWeight: '900', marginTop: 2 },
  panel: { padding: 16, borderWidth: 1, backgroundColor: 'rgba(6, 9, 26, 0.82)', marginBottom: 14, overflow: 'hidden' },
  panelEdge: { position: 'absolute', top: 0, width: '40%', height: 2 },
  panelHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' },
  panelCode: { fontSize: 9, fontWeight: '900', letterSpacing: 2, paddingHorizontal: 7, paddingVertical: 4, borderWidth: 1, overflow: 'hidden' },
  panelTitle: { color: colors.text, fontSize: 16, fontWeight: '800', flexShrink: 1 },
  cmd: { minHeight: 46, paddingHorizontal: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.5, shadowRadius: 12, shadowOffset: { width: 0, height: 0 } },
  cmdText: { fontSize: 13, fontWeight: '900', letterSpacing: 1 },
  disabled: { opacity: 0.5 },
  loader: { alignItems: 'center', justifyContent: 'center', paddingVertical: 36, gap: 14 },
  loaderInline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reticle: { width: 52, height: 52, borderRadius: 26, borderWidth: 2, borderColor: 'transparent' },
  reticleSm: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: 'transparent' },
  loaderCopy: { alignItems: 'center', gap: 8 },
  loaderCopyInline: { flexShrink: 1 },
  loaderCode: { fontSize: 9, fontWeight: '900', letterSpacing: 2.6, opacity: 0.85 },
  loaderText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', letterSpacing: 0.6 },
  bar: { flexDirection: 'row', gap: 3 },
  seg: { width: 13, height: 7, transform: [{ skewX: '-18deg' }] },
});
