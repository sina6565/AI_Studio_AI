import React from 'react';
import TouchableOpacity from '../sound/SoundTouchableOpacity';
import { StyleSheet, Text, TouchableOpacity as NativeTouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { setAppLanguage, type AppLanguage } from '../i18n/switchLanguage';
import { colors } from '../theme';

const OPTIONS: { lang: AppLanguage; label: string; name: string }[] = [
  { lang: 'en', label: 'EN', name: 'English' },
  { lang: 'fa', label: 'فارسی', name: 'فارسی' },
];

/**
 * Always-visible EN | فارسی switch, the same control as the web app. Each
 * option is written in its own script so someone who reads only one of the
 * two languages can still find it.
 */
export default function LanguageToggle() {
  const { t, i18n } = useTranslation();
  const current: AppLanguage = i18n.language?.startsWith('fa') ? 'fa' : 'en';

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('language.label')}
      style={styles.group}
      testID="language-toggle"
    >
      {OPTIONS.map((option, index) => {
        const active = current === option.lang;
        return (
          <React.Fragment key={option.lang}>
            {index > 0 ? <View style={styles.divider} /> : null}
            <TouchableOpacity
              accessibilityRole="radio"
              accessibilityState={{ selected: active, checked: active }}
              accessibilityLabel={option.name}
              onPress={() => {
                if (!active) void setAppLanguage(option.lang);
              }}
              style={[styles.option, active && styles.optionActive]}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            >
              <Text style={[styles.label, active && styles.labelActive]}>{option.label}</Text>
            </TouchableOpacity>
          </React.Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    // Keep EN on the left in both layouts, like the web switch (dir="ltr").
    flexDirection: 'row',
    direction: 'ltr',
    alignItems: 'center',
    padding: 3,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: 'rgba(10, 16, 32, 0.78)',
  },
  divider: {
    width: 1,
    height: 14,
    marginHorizontal: 1,
    backgroundColor: colors.border,
  },
  option: {
    minWidth: 40,
    minHeight: 30,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: 15,
  },
  optionActive: {
    backgroundColor: 'rgba(231, 189, 114, 0.18)',
  },
  label: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  labelActive: {
    color: colors.gold,
  },
});
