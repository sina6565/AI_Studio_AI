import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useTranslation } from 'react-i18next';

/** Gold "Plus" badge for Plus-only features (website builder, Android APK export, 3D character). */
export default function PlusBadge({ small = false }: { small?: boolean }) {
  const { t } = useTranslation();
  return (
    <Text numberOfLines={1} style={[styles.badge, small && styles.small]} accessibilityLabel={t('plusPricing.plusOnly')} testID="plus-badge">
      {t('plusPricing.badge')}
    </Text>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'center',
    flexShrink: 0,
    overflow: 'hidden',
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#F5A524',
    color: '#2A1500',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.6,
    writingDirection: 'ltr',
    shadowColor: '#FFB43C',
    shadowOpacity: 0.6,
    shadowRadius: 8,
  },
  small: { fontSize: 9, paddingHorizontal: 6, paddingVertical: 1 },
});
