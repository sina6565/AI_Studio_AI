import React, { useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ImageSourcePropType,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useMotionAllowed } from '../hooks/useMotionAllowed';

type Props = {
  accent: string;
  art: ImageSourcePropType;
  eyebrow: string;
  index?: string;
  height?: number;
  testID?: string;
  title: string;
  subtitle?: string;
};

export default function CinematicHeader({
  accent,
  art,
  eyebrow,
  index,
  height = 236,
  testID,
  title,
  subtitle,
}: Props) {
  const { i18n } = useTranslation();
  const focused = useIsFocused();
  const motionAllowed = useMotionAllowed();
  const { width } = useWindowDimensions();
  const isPersian = i18n.language.startsWith('fa');
  const [motion] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!focused || !motionAllowed) {
      motion.stopAnimation();
      motion.setValue(0);
      return undefined;
    }

    const drift = Animated.loop(
      Animated.sequence([
        Animated.timing(motion, {
          toValue: 1,
          duration: 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(motion, {
          toValue: 0,
          duration: 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    drift.start();
    return () => drift.stop();
  }, [focused, motion, motionAllowed]);

  const scale = motion.interpolate({ inputRange: [0, 1], outputRange: [1.02, 1.09] });
  const translateY = motion.interpolate({ inputRange: [0, 1], outputRange: [2, -10] });
  const beamX = motion.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.8, width * 0.8] });
  const beamOpacity = motion.interpolate({ inputRange: [0, 0.2, 0.8, 1], outputRange: [0, 0.22, 0.22, 0] });

  return (
    <View testID={testID} style={[styles.frame, { height, borderColor: `${accent}88` }]}>
      <Animated.Image
        source={art}
        resizeMode="cover"
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={[styles.art, { transform: [{ scale }, { translateY }] }]}
      />
      <View pointerEvents="none" style={styles.shade} />
      <View pointerEvents="none" style={[styles.accentGlow, { borderColor: `${accent}55`, shadowColor: accent }]} />
      <Animated.View
        pointerEvents="none"
        style={[styles.lightSweep, { backgroundColor: accent, shadowColor: accent, opacity: beamOpacity, transform: [{ translateX: beamX }] }]}
      />
      <View pointerEvents="none" style={[styles.indexMark, { borderColor: `${accent}AA` }]}>
        <Text style={[styles.indexText, { color: accent }]}>{index ?? 'S / STUDIO'}</Text>
      </View>
      <View pointerEvents="none" style={styles.copy}>
        <Text style={[styles.eyebrow, { color: accent }, isPersian && styles.rtl]}>{eyebrow}</Text>
        <Text numberOfLines={2} style={[styles.title, isPersian && styles.rtl]}>{title}</Text>
        {subtitle ? <Text numberOfLines={3} style={[styles.subtitle, isPersian && styles.rtl]}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    alignSelf: 'stretch',
    backgroundColor: '#080D1A',
    borderRadius: 24,
    borderWidth: 1,
    marginBottom: 18,
    overflow: 'hidden',
  },
  art: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(2, 5, 12, 0.46)' },
  accentGlow: {
    position: 'absolute',
    width: 210,
    height: 210,
    right: -88,
    top: -110,
    borderWidth: 1,
    borderRadius: 110,
    shadowOpacity: 0.45,
    shadowRadius: 22,
  },
  lightSweep: {
    position: 'absolute',
    top: '12%',
    bottom: '12%',
    left: '50%',
    width: 2,
    shadowOpacity: 0.85,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
  },
  indexMark: {
    position: 'absolute',
    top: 14,
    right: 14,
    borderWidth: 1,
    borderRadius: 18,
    backgroundColor: 'rgba(5, 8, 18, 0.66)',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  indexText: { fontSize: 8, fontWeight: '900', letterSpacing: 1.4 },
  copy: { position: 'absolute', left: 18, right: 18, bottom: 18 },
  eyebrow: { fontSize: 9, fontWeight: '900', letterSpacing: 1.8, textTransform: 'uppercase' },
  title: {
    color: '#FFFFFF',
    fontSize: 25,
    fontWeight: '900',
    lineHeight: 32,
    marginTop: 6,
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowRadius: 10,
  },
  subtitle: {
    color: '#E4EAF6',
    fontSize: 12,
    lineHeight: 19,
    marginTop: 5,
    textShadowColor: 'rgba(0,0,0,0.95)',
    textShadowRadius: 8,
  },
  rtl: { textAlign: 'right', writingDirection: 'rtl', letterSpacing: 0 },
});
