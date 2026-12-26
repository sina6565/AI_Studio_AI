import React, { useEffect, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { PRO_ART } from '../proSections';

/**
 * The VIDEO world's moving key visual on mobile (same art as the web): "Iron Warden", an original
 * SINA character (armoured future police android made for this project, not a film franchise
 * character), on a cinematic film strip over a night city. Plain Animated on the native driver:
 *   city slow pan → tilted film strip scrolling endlessly → the Warden breathing with a slow
 *   camera push → muzzle flash with a burst of sparks every few seconds → a light sweep.
 * `active` false (off screen, background, reduce motion) holds the composed still frame.
 */
export const FLASH_EVERY_MS = 3400;
const SPARKS = 10;

export default function VideoHero({ width, height = Math.round(width * 0.62), active, rtl = false, children }: { width: number; height?: number; active: boolean; rtl?: boolean; children?: React.ReactNode }) {
  const { t } = useTranslation();
  const [loop] = useState(() => new Animated.Value(0));
  const [strip] = useState(() => new Animated.Value(0));
  const [flash] = useState(() => new Animated.Value(0));
  const [sweep] = useState(() => new Animated.Value(0));
  const frameW = Math.round(height * 0.42 * 1.6);
  const stripW = (frameW + 8) * PRO_ART.filmFrames.length;

  useEffect(() => {
    if (!active) {
      loop.setValue(0.5);
      strip.setValue(0);
      flash.setValue(0);
      sweep.setValue(0);
      return undefined;
    }
    const breathe = Animated.loop(Animated.sequence([
      Animated.timing(loop, { toValue: 1, duration: 5500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(loop, { toValue: 0, duration: 5500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    const roll = Animated.loop(Animated.timing(strip, { toValue: 1, duration: 22000, easing: Easing.linear, useNativeDriver: true }));
    const shots = Animated.loop(Animated.sequence([
      Animated.delay(FLASH_EVERY_MS - 600),
      Animated.timing(flash, { toValue: 1, duration: 80, useNativeDriver: true }),
      Animated.timing(flash, { toValue: 0, duration: 520, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]));
    const light = Animated.loop(Animated.sequence([
      Animated.timing(sweep, { toValue: 1, duration: 2800, easing: Easing.bezier(0.5, 0, 0.3, 1), useNativeDriver: true }),
      Animated.delay(3600),
      Animated.timing(sweep, { toValue: 0, duration: 0, useNativeDriver: true }),
    ]));
    breathe.start(); roll.start(); shots.start(); light.start();
    return () => { breathe.stop(); roll.stop(); shots.stop(); light.stop(); };
  }, [active, flash, loop, strip, sweep]);

  const wardenH = height * 1.02;
  const wardenW = wardenH * PRO_ART.wardenAspect;
  const wardenLeft = rtl ? width - wardenW * 0.92 : -wardenW * 0.08;
  const mx = rtl ? 1 - PRO_ART.muzzle.x : PRO_ART.muzzle.x;
  const muzzle = { x: wardenLeft + wardenW * mx, y: height - wardenH + wardenH * PRO_ART.muzzle.y };
  const frames = [...PRO_ART.filmFrames, ...PRO_ART.filmFrames];

  return (
    <View style={[styles.root, { width, height }]} testID="video-hero" accessible accessibilityRole="image" accessibilityLabel={t('pro.videoHero')}>
      <Animated.Image
        source={PRO_ART.videoCity}
        resizeMode="cover"
        style={[styles.city, { width: width * 1.2, height, transform: [{ translateX: loop.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.12, 0] }) }] }]}
      />
      <View style={[styles.strip, { top: height * 0.46, height: height * 0.42, transform: [{ rotate: rtl ? '7deg' : '-7deg' }] }]}>
        <Animated.View style={[styles.track, { transform: [{ translateX: strip.interpolate({ inputRange: [0, 1], outputRange: rtl ? [-stripW, 0] : [0, -stripW] }) }] }]}>
          {frames.map((src, i) => (
            <View key={i} style={[styles.frame, { width: frameW }]}>
              <Image source={src} style={StyleSheet.absoluteFill} resizeMode="cover" />
            </View>
          ))}
        </Animated.View>
        <View style={[styles.holes, { top: 2 }]} />
        <View style={[styles.holes, { bottom: 2 }]} />
      </View>
      <Animated.View
        style={{
          position: 'absolute', left: wardenLeft, top: height - wardenH, width: wardenW, height: wardenH,
          transform: [
            { translateY: loop.interpolate({ inputRange: [0, 1], outputRange: [0, -height * 0.02] }) },
            { scale: loop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) },
          ],
        }}
      >
        <Image source={PRO_ART.ironWarden} style={[StyleSheet.absoluteFill, rtl ? { transform: [{ scaleX: -1 }] } : null]} resizeMode="contain" />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        testID="video-hero-flash"
        style={[styles.flash, {
          left: muzzle.x - 40, top: muzzle.y - 46,
          opacity: flash,
          transform: [{ scale: flash.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.2] }) }],
        }]}
      />
      {Array.from({ length: SPARKS }).map((_, i) => {
        const a = -Math.PI / 2 + ((i / (SPARKS - 1)) - 0.5) * 1.8;
        const dist = 40 + (i % 3) * 22;
        return (
          <Animated.View
            key={i}
            pointerEvents="none"
            style={[styles.spark, {
              left: muzzle.x, top: muzzle.y,
              opacity: flash,
              transform: [
                { translateX: flash.interpolate({ inputRange: [0, 1], outputRange: [Math.cos(a) * dist, 0] }) },
                { translateY: flash.interpolate({ inputRange: [0, 1], outputRange: [Math.sin(a) * dist + 18, 0] }) },
                { rotate: `${Math.round((a * 180) / Math.PI) + 90}deg` },
              ],
            }]}
          />
        );
      })}
      <Animated.View pointerEvents="none" style={[styles.sweep, { height, transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.4, width * 1.2] }) }, { rotate: '12deg' }] }]} />
      <View pointerEvents="none" style={styles.vignette} />
      <View pointerEvents="none" style={styles.barTop} />
      <View pointerEvents="none" style={styles.barBottom} />
      <View pointerEvents="none" style={[styles.rec, rtl ? { right: 14 } : { left: 14 }]}>
        <View style={styles.recDot} />
        <Text style={styles.recText}>REC 00:00:08</Text>
      </View>
      {children ? <View style={[styles.copy, rtl ? { left: 14, alignItems: 'flex-start' } : { right: 14, alignItems: 'flex-end' }]}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { overflow: 'hidden', borderRadius: 22, backgroundColor: '#03050C', borderWidth: 1, borderColor: 'rgba(255, 170, 80, 0.32)' },
  city: { position: 'absolute', top: 0, left: 0, opacity: 0.85 },
  strip: { position: 'absolute', left: -40, right: -40, backgroundColor: '#07070A', borderTopWidth: 9, borderBottomWidth: 9, borderColor: '#0B0B10', overflow: 'hidden' },
  track: { flexDirection: 'row', height: '100%' },
  frame: { height: '100%', marginRight: 8, overflow: 'hidden', borderRadius: 2, backgroundColor: '#111' },
  holes: { position: 'absolute', left: 0, right: 0, height: 4, borderStyle: 'dashed', borderWidth: 2, borderColor: 'rgba(255, 236, 200, 0.45)', borderRadius: 1 },
  flash: { position: 'absolute', width: 80, height: 80, borderRadius: 40, backgroundColor: 'rgba(255, 214, 140, 0.95)', shadowColor: '#FF9A3C', shadowOpacity: 1, shadowRadius: 24, shadowOffset: { width: 0, height: 0 } },
  spark: { position: 'absolute', width: 2, height: 10, borderRadius: 1, backgroundColor: '#FFD27A' },
  sweep: { position: 'absolute', top: 0, width: 70, backgroundColor: 'rgba(255, 255, 255, 0.12)' },
  vignette: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(3, 5, 12, 0.18)' },
  barTop: { position: 'absolute', top: 0, left: 0, right: 0, height: 16, backgroundColor: '#000' },
  barBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 16, backgroundColor: '#000' },
  rec: { position: 'absolute', top: 24, flexDirection: 'row', alignItems: 'center', gap: 6 },
  recDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#FF3B30' },
  recText: { color: 'rgba(255, 235, 210, 0.88)', fontSize: 10, fontWeight: '800', letterSpacing: 2 },
  copy: { position: 'absolute', top: 24, maxWidth: '58%' },
});
