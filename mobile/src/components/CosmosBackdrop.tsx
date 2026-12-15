import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { COSMOS_ART } from '../cosmosArt';
import SoftGlow from './SoftGlow';

/**
 * Full-screen cosmos behind a screen: the landing's nebula still with its warm
 * core glow and darker floor baked in (scripts/build-cosmos-assets.py), plus an
 * optional glow in a world's colour. Decorative: hidden from screen readers and
 * never takes touches.
 */
export default function CosmosBackdrop({ tint }: { tint?: string }) {
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.clip]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Image source={COSMOS_ART.backdrop} style={styles.image} resizeMode="cover" />
      {tint ? <SoftGlow diameter={420} color={tint} strength={0.26} style={styles.tint} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  image: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  tint: { position: 'absolute', top: -40, alignSelf: 'center' },
});
