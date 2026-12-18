import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { glass, rimColor, shouldBlur, type GlassRim } from '../glass';

function useReduceTransparency(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceTransparencyEnabled?.()
      .then((v) => { if (alive) setOn(Boolean(v)); })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.('reduceTransparencyChanged', (v: boolean) => setOn(Boolean(v)));
    return () => {
      alive = false;
      sub?.remove();
    };
  }, []);
  return on;
}

/**
 * Frosted glass plate: backdrop blur (iOS), frost fill, hairline edge with a
 * brighter top highlight, a soft top sheen and a rim light (gold, neon or a
 * world colour). Falls back to a translucent plate without blur.
 */
export default function GlassView({
  children,
  style,
  rim = 'plain',
  radius = glass.radius.card,
  glow = false,
  testID,
}: {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  rim?: GlassRim;
  radius?: number;
  glow?: boolean;
  testID?: string;
}) {
  const reduceTransparency = useReduceTransparency();
  const blur = shouldBlur(Platform.OS, reduceTransparency);
  const edge = rimColor(rim);
  return (
    <View
      testID={testID}
      style={[
        styles.plate,
        { borderRadius: radius, borderColor: edge, backgroundColor: blur ? glass.fill : glass.fillSolid },
        glow && { shadowColor: rim === 'gold' ? glass.goldGlow : edge, shadowOpacity: 0.32, shadowRadius: 18, elevation: 6 },
        style,
      ]}
    >
      {blur ? <BlurView intensity={glass.blurIntensity} tint="dark" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]} /> : null}
      {blur ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: glass.tint, borderRadius: radius }]} /> : null}
      <View pointerEvents="none" style={[styles.sheen, { borderTopLeftRadius: radius, borderTopRightRadius: radius }]} />
      <View pointerEvents="none" style={[styles.highlight, { left: radius * 0.6, right: radius * 0.6 }]} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  plate: {
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 5,
  },
  sheen: { position: 'absolute', top: 0, left: 0, right: 0, height: '46%', backgroundColor: glass.sheen },
  highlight: { position: 'absolute', top: 0, height: 1, backgroundColor: glass.edgeTop },
});
