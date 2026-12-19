import React, { useEffect, useMemo, useRef, useState } from 'react';
import TouchableOpacity from '../sound/SoundTouchableOpacity';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import CosmosBackdrop from '../components/CosmosBackdrop';
import LanguageToggle from '../components/LanguageToggle';
import SinaAvatar from '../components/SinaAvatar';
import { PLANET_ART } from '../cosmosArt';
import { useAuth } from '../context/AuthContext';
import { useMotionAllowed } from '../hooks/useMotionAllowed';
import { useTypewriter } from '../hooks/useTypewriter';
import { GUIDE_TOPICS, getTopic, routeIdea, type GuideTopic, type GuideTopicId } from '../guide';
import type { RootStackParamList } from '../navigation/types';
import { getWorld } from '../worlds';
import { colors } from '../theme';
import api from '../services/api';
import { sound } from '../sound/sounds';
import { speakSina, stopSina } from '../voice/sinaVoice';

type Props = NativeStackScreenProps<RootStackParamList, 'Guide'>;

/**
 * SINA, the studio's guide: greets the user, says what the platform can make,
 * asks what they want to create and takes them straight to that world, with a
 * ready idea if they want one. An idea that names a world routes locally; any
 * other question goes to the server's free text model for a short, app-scoped
 * answer (POST /v1/guide/ask). Without a text model SINA says it guides the
 * app's sections and features only. Lines are read aloud with the phone's own
 * voice when sound is on (or on "Hear SINA").
 */
export default function GuideScreen({ navigation, route }: Props) {
  const { t, i18n } = useTranslation();
  const { authenticated } = useAuth();
  const isPersian = i18n.language?.startsWith('fa');
  const focused = useIsFocused();
  const motion = useMotionAllowed() && focused;
  const { width } = useWindowDimensions();
  const [topicId, setTopicId] = useState<GuideTopicId | null>(route.params?.topic ?? null);
  const [tour, setTour] = useState(0);
  const [idea, setIdea] = useState('');
  const [unsure, setUnsure] = useState(false);
  // a short answer from the guide model (or its fallback line), shown as SINA's line
  const [answer, setAnswer] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);
  const askSeq = useRef(0);
  const lang: 'en' | 'fa' = isPersian ? 'fa' : 'en';
  const enT = i18n.getFixedT('en');
  const rtl = isPersian ? styles.rtlText : null;
  const row = isPersian ? styles.rowRtl : null;

  const topic = topicId ? getTopic(topicId) : null;
  // What SINA says: the greeting, a step of the capability tour, or the chosen topic.
  const line = useMemo(() => {
    if (thinking) return t('guide.thinking');
    if (answer) return answer;
    if (unsure) return t('guide.unsure');
    if (topic) return t(`guide.topics.${topic.id}.line`);
    if (tour === 0) return t('guide.greeting');
    return t(`guide.topics.${GUIDE_TOPICS[(tour - 1) % GUIDE_TOPICS.length].id}.line`);
  }, [answer, t, thinking, topic, tour, unsure]);
  const { shown, talking } = useTypewriter(line, motion);

  const avatar = Math.min(Math.max(width * 0.56, 180), 260);

  const open = (target: GuideTopic, prompt?: string) => {
    if (target.tab) {
      if (authenticated) navigation.navigate('Main', { screen: target.tab });
      else navigation.navigate('Auth', { mode: 'login' });
      return;
    }
    navigation.navigate('World', {
      world: target.world,
      ...(target.mode ? { mode: target.mode } : {}),
      ...(prompt ? { prompt } : {}),
    });
  };

  // SINA reads its lines aloud when sound is on (never on its own while muted)
  const say = (text: string, enText?: string) => {
    if (sound.isEnabled()) void speakSina(text, lang, enText);
  };
  useEffect(() => () => {
    void stopSina();
  }, []);

  const askIdea = async () => {
    const found = routeIdea(idea);
    setAnswer(null);
    if (found) {
      setUnsure(false);
      setTopicId(found);
      return;
    }
    setTopicId(null);
    setUnsure(false);
    setThinking(true);
    const seq = ++askSeq.current;
    let text: string;
    let enText: string | undefined;
    try {
      const res = await api.askGuide(idea, lang);
      if (res.answer) text = res.answer;
      else if (!res.configured) {
        text = t('guide.noModel');
        enText = enT('guide.noModel');
      } else {
        text = t('guide.askError');
        enText = enT('guide.askError');
      }
    } catch {
      text = t('guide.askError');
      enText = enT('guide.askError');
    }
    if (seq !== askSeq.current) return;
    setThinking(false);
    setAnswer(text);
    say(text, enText);
  };

  const goBack = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('Home');
  };

  const ideas = topic ? (t(`guide.topics.${topic.id}.ideas`, { returnObjects: true }) as unknown) : null;
  const ideaList = Array.isArray(ideas) ? (ideas as string[]) : [];

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <CosmosBackdrop tint={topic ? getWorld(topic.world).color : '#FFB547'} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={[styles.topBar, row]}>
            <TouchableOpacity testID="guide-back" accessibilityRole="button" accessibilityLabel={t('world.back')} onPress={goBack} style={styles.backButton}>
              <Text style={styles.backText}>{isPersian ? '→' : '←'}  {t('world.back')}</Text>
            </TouchableOpacity>
            <LanguageToggle />
          </View>

          <View style={styles.stage}>
            <SinaAvatar size={avatar} talking={talking} active={motion} testID="guide-avatar" tricks />
          </View>
          <Text style={styles.name}>SINA</Text>
          <Text style={[styles.role, isPersian ? styles.rtlCenter : null]}>{t('guide.role')}</Text>

          <View style={styles.bubble} testID="guide-bubble" accessibilityLiveRegion="polite" accessible accessibilityLabel={line}>
            <View style={styles.bubbleTail} />
            {/* the full line reserves the bubble's height, so it does not grow while SINA speaks */}
            <Text style={[styles.bubbleText, rtl, styles.ghost]} importantForAccessibility="no" accessibilityElementsHidden>{line}</Text>
            <Text style={[styles.bubbleText, rtl, styles.spoken]} testID="guide-line">{shown}</Text>
          </View>
          <TouchableOpacity
            testID="guide-listen"
            accessibilityRole="button"
            accessibilityLabel={t('guide.listen')}
            onPress={() => void speakSina(line, lang, answer ? undefined : tour === 0 && !topic && !unsure ? enT('guide.greeting') : undefined)}
            style={[styles.listen, row]}
          >
            <Text style={styles.listenGlyph}>🔊</Text>
            <Text style={styles.listenText}>{t('guide.listen')}</Text>
          </TouchableOpacity>

          {!topic ? (
            <TouchableOpacity
              testID="guide-tour"
              accessibilityRole="button"
              onPress={() => {
                setUnsure(false);
                setAnswer(null);
                setTour((n) => n + 1);
              }}
              style={styles.tourButton}
            >
              <Text style={styles.tourText}>{tour === 0 ? t('guide.tourStart') : t('guide.tourNext')}</Text>
            </TouchableOpacity>
          ) : null}

          {topic ? (
            <View style={styles.card} testID={`guide-topic-${topic.id}`}>
              <View style={[styles.topicHead, row]}>
                <Image source={PLANET_ART[topic.world]} style={styles.topicPlanet} resizeMode="contain" />
                <Text style={[styles.cardTitle, rtl, styles.flex]}>{t(`guide.topics.${topic.id}.title`)}</Text>
              </View>
              <TouchableOpacity testID="guide-open" accessibilityRole="button" style={styles.primary} onPress={() => open(topic)}>
                <Text style={styles.primaryText}>{t(`guide.topics.${topic.id}.cta`)}</Text>
              </TouchableOpacity>
              {ideaList.length ? (
                <>
                  <Text style={[styles.label, rtl]}>{t('guide.ideasTitle')}</Text>
                  {ideaList.map((text, i) => (
                    <TouchableOpacity
                      key={text}
                      testID={`guide-idea-${i}`}
                      accessibilityRole="button"
                      style={styles.ideaRow}
                      onPress={() => open(topic, text)}
                    >
                      <Text style={[styles.ideaText, rtl]}>✦ {text}</Text>
                    </TouchableOpacity>
                  ))}
                </>
              ) : null}
              <TouchableOpacity accessibilityRole="button" style={styles.secondary} onPress={() => setTopicId(null)} testID="guide-other">
                <Text style={styles.secondaryText}>{t('guide.somethingElse')}</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <Text style={[styles.question, isPersian ? styles.rtlCenter : null]}>{t('guide.question')}</Text>
          <View style={[styles.topics, row]} testID="guide-topics">
            {GUIDE_TOPICS.map((item) => {
              const w = getWorld(item.world);
              const selected = topicId === item.id;
              return (
                <TouchableOpacity
                  key={item.id}
                  testID={`guide-chip-${item.id}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    setUnsure(false);
                    setAnswer(null);
                    setTopicId(item.id);
                  }}
                  style={[styles.topicChip, row, selected && { borderColor: w.light, backgroundColor: 'rgba(255,255,255,0.08)' }]}
                >
                  <Image source={PLANET_ART[item.world]} style={styles.chipPlanet} resizeMode="contain" />
                  <Text style={[styles.topicChipText, selected && { color: w.light }]}>{t(`guide.topics.${item.id}.chip`)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.card}>
            <Text style={[styles.label, rtl, styles.noTop]}>{t('guide.askLabel')}</Text>
            <TextInput
              testID="guide-idea"
              value={idea}
              onChangeText={setIdea}
              placeholder={t('guide.askPlaceholder')}
              placeholderTextColor={colors.subtle}
              multiline
              maxLength={400}
              style={[styles.input, isPersian && styles.rtlInput]}
              accessibilityLabel={t('guide.askLabel')}
            />
            <TouchableOpacity
              testID="guide-ask"
              accessibilityRole="button"
              disabled={!idea.trim() || thinking}
              onPress={() => void askIdea()}
              style={[styles.primary, (!idea.trim() || thinking) && styles.disabled]}
            >
              <Text style={styles.primaryText}>{t('guide.askButton')}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  listen: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, minHeight: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: 'rgba(143, 243, 255, 0.5)', backgroundColor: 'rgba(8, 16, 34, 0.7)' },
  listenGlyph: { fontSize: 13 },
  listenText: { color: '#BFF6FF', fontSize: 12, fontWeight: '800' },
  safe: { flex: 1, backgroundColor: '#05070F' },
  flex: { flex: 1 },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8 },
  rowRtl: { flexDirection: 'row-reverse' },
  backButton: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 4 },
  backText: { color: colors.text, fontSize: 14, fontWeight: '700' },
  stage: { alignItems: 'center', marginTop: 8 },
  name: {
    color: colors.gold,
    textAlign: 'center',
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 6,
    marginTop: 2,
    textShadowColor: 'rgba(255, 170, 60, 0.6)',
    textShadowRadius: 12,
  },
  role: { color: colors.muted, textAlign: 'center', fontSize: 13, marginTop: 2 },
  bubble: {
    marginTop: 16,
    padding: 16,
    minHeight: 92,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(143, 243, 255, 0.45)',
    backgroundColor: 'rgba(8, 16, 34, 0.9)',
    shadowColor: '#56D9F5',
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  bubbleTail: {
    position: 'absolute',
    top: -8,
    alignSelf: 'center',
    width: 16,
    height: 16,
    transform: [{ rotate: '45deg' }],
    borderLeftWidth: 1,
    borderTopWidth: 1,
    borderColor: 'rgba(143, 243, 255, 0.45)',
    backgroundColor: 'rgba(8, 16, 34, 1)',
  },
  bubbleText: { color: colors.text, fontSize: 16, lineHeight: 25, fontWeight: '600' },
  ghost: { opacity: 0 },
  spoken: { position: 'absolute', top: 16, left: 16, right: 16 },
  tourButton: { alignSelf: 'center', marginTop: 10, minHeight: 40, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 20, borderWidth: 1, borderColor: 'rgba(231, 189, 114, 0.55)' },
  tourText: { color: colors.gold, fontSize: 13, fontWeight: '800' },
  question: { color: colors.text, fontSize: 18, fontWeight: '900', marginTop: 24, textAlign: 'center' },
  topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12, justifyContent: 'center' },
  topicChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingStart: 6,
    paddingEnd: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: 'rgba(10, 16, 32, 0.78)',
  },
  chipPlanet: { width: 26, height: 26 },
  topicChipText: { color: colors.text, fontSize: 13, fontWeight: '800' },
  card: {
    marginTop: 18,
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(231, 189, 114, 0.38)',
    backgroundColor: 'rgba(8, 12, 26, 0.88)',
  },
  topicHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  topicPlanet: { width: 44, height: 44 },
  cardTitle: { color: colors.text, fontSize: 18, fontWeight: '900' },
  label: { color: colors.gold, fontSize: 11, fontWeight: '900', letterSpacing: 1.4, marginTop: 16, marginBottom: 8 },
  noTop: { marginTop: 0 },
  ideaRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(157, 190, 231, 0.12)' },
  ideaText: { color: colors.text, fontSize: 14, lineHeight: 21 },
  input: {
    minHeight: 72,
    color: colors.text,
    fontSize: 15,
    lineHeight: 22,
    textAlignVertical: 'top',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  rtlInput: { textAlign: 'right', writingDirection: 'rtl' },
  primary: {
    marginTop: 14,
    minHeight: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.gold,
    borderWidth: 1,
    borderColor: '#FFE2A3',
  },
  primaryText: { color: '#1F1405', fontSize: 15, fontWeight: '900' },
  disabled: { opacity: 0.45 },
  secondary: { marginTop: 8, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: colors.primary, fontSize: 14, fontWeight: '700' },
  rtlText: { writingDirection: 'rtl', textAlign: 'right', letterSpacing: 0 },
  rtlCenter: { writingDirection: 'rtl', textAlign: 'center', letterSpacing: 0 },
});
