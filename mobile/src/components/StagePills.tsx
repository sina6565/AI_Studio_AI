import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { V2_STAGES, type StageWorld } from '../v2Stages';

/**
 * Promo v2 build readout: the world's stages as pills, the current one in
 * gold, the finished ones outlined in gold. Static (no animation loop), so it
 * costs nothing on weak phones. Reads right-to-left in Persian.
 */
export default function StagePills({ world, active }: { world: StageWorld; active: number }) {
  const { t, i18n } = useTranslation();
  const rtl = i18n.language?.startsWith('fa');
  const steps = V2_STAGES[world];
  return (
    <View
      testID={`stage-pills-${world}`}
      accessibilityRole="progressbar"
      accessibilityLabel={t('v2.stagesLabel')}
      accessibilityValue={{ min: 1, max: steps.length, now: active + 1, text: t(`v2.stages.${steps[active]}`) }}
      style={[styles.row, rtl && styles.rtl]}
    >
      {steps.map((s, i) => (
        <View key={s} testID={i === active ? `stage-pill-on-${s}` : undefined} style={[styles.pill, i < active && styles.done, i === active && styles.on]}>
          <Text style={[styles.text, rtl && styles.textFa, i < active && styles.textDone, i === active && styles.textOn]} numberOfLines={1}>
            {t(`v2.stages.${s}`)}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  rtl: { flexDirection: 'row-reverse' },
  pill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(150, 175, 255, 0.24)', backgroundColor: 'rgba(8, 12, 40, 0.55)' },
  done: { borderColor: 'rgba(242, 194, 92, 0.5)' },
  on: { backgroundColor: '#F2C25C', borderColor: '#FFE4A1' },
  text: { color: 'rgba(225, 230, 255, 0.72)', fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  textFa: { fontSize: 12, letterSpacing: 0 },
  textDone: { color: '#FFE4A1' },
  textOn: { color: '#1A1204' },
});
