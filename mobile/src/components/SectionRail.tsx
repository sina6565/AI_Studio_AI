import React, { useState } from 'react';
import { Animated, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { entranceStyle, pressSpring, useStaggeredEntrance } from '../motion';
import { PRO_SECTIONS, type ProSection } from '../proSections';
import { sound } from '../sound/sounds';

/**
 * Seven glowing section cards in a horizontal rail (the owner's reference mockups): art on top,
 * name + one line, a coloured CTA pill. Cards spring in one after another; a press squashes the
 * card and plays that section's orchestral cue before `onSelect` routes it.
 */
function Card({ s, entrance, allowed, rtl, onSelect }: { s: ProSection; entrance: Animated.Value; allowed: boolean; rtl: boolean; onSelect: (s: ProSection) => void }) {
  const { t } = useTranslation();
  const [press] = useState(() => new Animated.Value(1));
  const spring = pressSpring(press, allowed);
  const enter = entranceStyle(entrance);
  return (
    <Animated.View style={[styles.cardWrap, { opacity: enter.opacity, transform: [...enter.transform, { scale: press }] }]}>
      <Pressable
        testID={`section-card-${s.id}`}
        accessibilityRole="button"
        accessibilityLabel={`${t(`pro.sections.${s.id}.name`)}. ${t(`pro.sections.${s.id}.sub`)}`}
        onPressIn={spring.in}
        onPressOut={spring.out}
        onPress={() => { sound.playSection(s.id); onSelect(s); }}
        style={[styles.card, { borderColor: `${s.color}99`, shadowColor: s.color }]}
      >
        <Image source={s.art} style={styles.art} resizeMode="cover" accessibilityElementsHidden importantForAccessibility="no" />
        <View style={styles.fade} pointerEvents="none" />
        <View style={styles.copy}>
          <Text style={[styles.name, rtl && styles.rtl]} numberOfLines={1}>{t(`pro.sections.${s.id}.name`)}</Text>
          <Text style={[styles.sub, rtl && styles.rtl]} numberOfLines={1}>{t(`pro.sections.${s.id}.sub`)}</Text>
          <View style={[styles.cta, { borderColor: s.color, backgroundColor: `${s.color}22` }, rtl && styles.ctaRtl]}>
            <Text style={[styles.ctaText, { color: s.color }]}>{t(`pro.sections.${s.id}.cta`)} {rtl ? '←' : '→'}</Text>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

export default function SectionRail({ active, allowed, rtl, onSelect }: { active: boolean; allowed: boolean; rtl: boolean; onSelect: (s: ProSection) => void }) {
  const entrances = useStaggeredEntrance(PRO_SECTIONS.length, active, allowed);
  const cards = PRO_SECTIONS.map((s, i) => (
    <Card key={s.id} s={s} entrance={entrances[i]} allowed={allowed} rtl={rtl} onSelect={onSelect} />
  ));
  return (
    <ScrollView
      horizontal
      testID="section-rail"
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.rail, rtl && styles.railRtl]}
      decelerationRate="fast"
      snapToInterval={CARD_W + GAP}
    >
      {cards}
    </ScrollView>
  );
}

const CARD_W = 150;
const GAP = 12;

const styles = StyleSheet.create({
  rail: { paddingHorizontal: 2, paddingVertical: 12, gap: GAP },
  railRtl: { flexDirection: 'row-reverse' },
  cardWrap: { width: CARD_W },
  card: {
    width: CARD_W,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    backgroundColor: '#070B1A',
    shadowOpacity: 0.55,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  art: { width: CARD_W, height: CARD_W },
  fade: { position: 'absolute', left: 0, right: 0, top: CARD_W * 0.55, height: CARD_W * 0.45, backgroundColor: 'rgba(5, 8, 20, 0.55)' },
  copy: { paddingHorizontal: 10, paddingBottom: 12, marginTop: -30 },
  name: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 8 },
  sub: { color: 'rgba(225, 232, 255, 0.75)', fontSize: 11, marginTop: 2 },
  cta: { alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1 },
  ctaRtl: { alignSelf: 'flex-end' },
  ctaText: { fontSize: 11, fontWeight: '800' },
  rtl: { textAlign: 'right', writingDirection: 'rtl' },
});
