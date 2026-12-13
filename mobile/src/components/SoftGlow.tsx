import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

/**
 * A soft round glow from a few stacked translucent circles, so it fades out
 * instead of ending in a hard disc edge (no gradient module needed).
 */
export default function SoftGlow({
  diameter,
  color,
  strength = 0.24,
  rings = 6,
  style,
}: {
  diameter: number;
  color: string;
  /** Opacity at the centre, where every circle overlaps. */
  strength?: number;
  rings?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const step = strength / rings;
  return (
    <View pointerEvents="none" style={[{ width: diameter, height: diameter, alignItems: 'center', justifyContent: 'center' }, style]}>
      {Array.from({ length: rings }, (_, i) => {
        const d = diameter * (1 - (i / rings) * 0.72);
        return (
          <View
            key={i}
            style={{ position: 'absolute', width: d, height: d, borderRadius: d / 2, backgroundColor: color, opacity: step }}
          />
        );
      })}
    </View>
  );
}
