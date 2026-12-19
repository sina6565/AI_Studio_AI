import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import TouchableOpacity from './SoundTouchableOpacity';
import { useTranslation } from 'react-i18next';
import { sound } from './sounds';

/** Speaker mute toggle for the Home top bar (stores the choice). */
export default function SoundToggle() {
  const { t } = useTranslation();
  const [on, setOn] = useState(sound.isEnabled());
  useEffect(() => sound.subscribe(setOn), []);
  return (
    <TouchableOpacity
      testID="sound-toggle"
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={on ? t('sound.mute') : t('sound.unmute')}
      onPress={() => {
        const next = !on;
        void sound.setEnabled(next);
        if (next) sound.play('click');
      }}
      style={[styles.btn, on ? styles.on : null]}
      hitSlop={6}
    >
      <View style={styles.bars} accessibilityElementsHidden importantForAccessibility="no">
        {[0.5, 1, 0.75].map((h, i) => (
          <View key={i} style={[styles.bar, { height: on ? 14 * h : 3 }]} />
        ))}
      </View>
      <Text style={styles.label}>{on ? t('sound.on') : t('sound.off')}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: {
    minHeight: 36,
    minWidth: 36,
    paddingHorizontal: 9,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: 'rgba(231, 189, 114, 0.4)',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  on: { borderColor: 'rgba(231, 189, 114, 0.8)', backgroundColor: 'rgba(60, 38, 8, 0.45)' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 14 },
  bar: { width: 3, borderRadius: 2, backgroundColor: '#FFD36B' },
  label: { color: '#F3D9A4', fontSize: 10, fontWeight: '800' },
});
