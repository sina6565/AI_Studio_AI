import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import TouchableOpacity from '../sound/SoundTouchableOpacity';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useConnectionStatus } from '../hooks/useConnectionStatus';
import { colors } from '../theme';

/** A slim banner shown only while the backend cannot be reached; never fakes success. */
export default function ConnectionBanner() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { online, checking, retry } = useConnectionStatus();
  if (online) return null;
  return (
    <View
      style={[styles.bar, { paddingTop: Math.max(insets.top, 6) }]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      testID="connection-banner"
    >
      <Text style={styles.text}>{t('errors.offline')}</Text>
      <TouchableOpacity
        onPress={retry}
        disabled={checking}
        accessibilityRole="button"
        accessibilityLabel={t('errors.retry')}
        style={styles.btn}
        testID="connection-retry"
      >
        <Text style={styles.btnText}>{checking ? '…' : t('errors.retry')}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 1000,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 8,
    backgroundColor: '#7A1F2B',
  },
  text: { flex: 1, color: colors.text, fontSize: 12, fontWeight: '600' },
  btn: { minHeight: 44, minWidth: 64, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  btnText: { color: colors.text, fontWeight: '800', fontSize: 13 },
});
