/**
 * Mobile App Entry Point
 */
import React, { useEffect, useState } from 'react';
import TouchableOpacity from './sound/SoundTouchableOpacity';
import {
  AccessibilityInfo,
  AppState,
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useTranslation } from 'react-i18next';
import './i18n/config';
import LanguageToggle from './components/LanguageToggle';
import { initializeAppLanguage } from './i18n/switchLanguage';
import { AuthProvider, useAuth } from './context/AuthContext';
import {
  AuthScreen,
  HomeScreen,
  WorldScreen,
  GuideScreen,
  EarnScreen,
  DashboardScreen,
  JobsScreen,
  ProjectsScreen,
  StudioScreen,
  WelcomeScreen,
} from './screens';
import { hasSeenWelcome } from './firstRun';
import api from './services/api';
import IntroFilm from './components/IntroFilm';
import { sound } from './sound/sounds';
import { colors } from './theme';
import { tabTheme } from './sections';
import type { RootStackParamList } from './navigation/types';

// Keep the branded splash (logo on #05070F) up until the saved language is loaded.
SplashScreen.preventAutoHideAsync().catch(() => undefined);

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator();

const screenOptions = {
  headerStyle: { backgroundColor: colors.backgroundRaised || colors.surface },
  headerTintColor: colors.text,
  headerTitleStyle: { color: colors.text, fontWeight: '700' as const },
  headerShadowVisible: false,
  headerBackTitleVisible: false,
  headerRight: () => <LanguageToggle />,
  tabBarStyle: {
    backgroundColor: colors.backgroundRaised || colors.surface,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    height: 64,
    paddingTop: 8,
    paddingBottom: 8,
  },
  tabBarActiveTintColor: colors.primary,
  tabBarInactiveTintColor: colors.subtle || colors.muted,
  tabBarButton: (props: {
    onPress?: (event: import('react-native').GestureResponderEvent) => void;
    onLongPress?: (event: import('react-native').GestureResponderEvent) => void;
    accessibilityLabel?: string;
    accessibilityState?: { selected?: boolean; disabled?: boolean };
    testID?: string;
    style?: import('react-native').StyleProp<import('react-native').ViewStyle>;
    children?: React.ReactNode;
  }) => (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel}
      accessibilityState={props.accessibilityState}
      testID={props.testID}
      style={props.style}
      onPress={props.onPress}
      onLongPress={props.onLongPress}
    >
      {props.children}
    </TouchableOpacity>
  ),
  tabBarLabelStyle: { fontSize: 10, fontWeight: '700' as const, letterSpacing: 0.2 },
};

function MainTabs({ navigation }: { navigation: { navigate: (screen: 'Home') => void } }) {
  const { t } = useTranslation();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => {
        // Each tab is a section: it lights in that section's colour, and the bar's edge follows it.
        const tab = tabTheme(route.name);
        return {
        ...screenOptions,
        tabBarActiveTintColor: tab.tint,
        tabBarActiveBackgroundColor: tab.fill,
        tabBarStyle: { ...screenOptions.tabBarStyle, borderTopColor: tab.edge },
        headerTitleStyle: { ...screenOptions.headerTitleStyle, color: tab.tint },
        headerLeft: () => (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="SINA"
            onPress={() => navigation.navigate('Home')}
            style={styles.homeButton}
          >
            <Text style={styles.homeButtonText}>SINA</Text>
          </TouchableOpacity>
        ),
        };
      }}
    >
      <Tab.Screen
        name="Dashboard"
        component={DashboardScreen}
        options={{ title: t('nav.dashboard') }}
      />
      <Tab.Screen
        name="Studio"
        component={StudioScreen}
        options={{ title: t('nav.studio') }}
      />
      <Tab.Screen
        name="Jobs"
        component={JobsScreen}
        options={{ title: t('nav.jobs') }}
      />
      <Tab.Screen
        name="Projects"
        component={ProjectsScreen}
        options={{ title: t('nav.projects') }}
      />
    </Tab.Navigator>
  );
}

function RootNavigator({ firstRun }: { firstRun: boolean }) {
  const { authenticated } = useAuth();

  return (
    <Stack.Navigator
      initialRouteName={firstRun ? 'Welcome' : 'Home'}
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#05070F' }, animation: 'fade' }}
    >
      {/* Home and World are in both stacks, so signing in from a builder returns to it. */}
      <Stack.Screen name="Welcome" component={WelcomeScreen} options={{ animation: 'fade' }} />
      <Stack.Screen name="Home" component={HomeScreen} options={{ animation: 'fade' }} />
      <Stack.Screen name="World" component={WorldScreen} options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="Guide" component={GuideScreen} options={{ animation: 'fade_from_bottom' }} />
      <Stack.Screen name="Earn" component={EarnScreen} options={{ animation: 'fade_from_bottom' }} />
      {authenticated ? (
        <Stack.Screen name="Main" component={MainTabs} />
      ) : (
        <Stack.Screen name="Auth" component={AuthScreen} />
      )}
    </Stack.Navigator>
  );
}

function App() {
  const [localeReady, setLocaleReady] = useState(false);
  const [firstRun, setFirstRun] = useState(false);
  // v3: the official logo film opens every launch (skippable; never with reduce motion).
  const [intro, setIntro] = useState(true);

  useEffect(() => {
    let mounted = true;
    const reduce = AccessibilityInfo.isReduceMotionEnabled?.().catch(() => false) ?? Promise.resolve(false);
    Promise.all([
      initializeAppLanguage().catch(() => undefined),
      // Stay signed in across launches (token kept in the OS keystore).
      api.restoreSession().catch(() => false),
      hasSeenWelcome().then((seen) => { if (mounted) setFirstRun(!seen); }),
      reduce.then((r) => {
        if (mounted && r) setIntro(false);
        return sound.load(Boolean(r));
      }).catch(() => undefined),
    ])
      .finally(() => {
        if (mounted) setLocaleReady(true);
      });

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (localeReady) SplashScreen.hideAsync().catch(() => undefined);
  }, [localeReady]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      sound.setAppActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!localeReady) return;
    if (intro) sound.pauseAmbience();
    else sound.resumeAmbience();
  }, [intro, localeReady]);

  if (!localeReady) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <NavigationContainer>
          <RootNavigator firstRun={firstRun} />
        </NavigationContainer>
        {intro && <IntroFilm onDone={() => setIntro(false)} />}
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#05070F',
  },
  homeButton: {
    marginStart: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(231, 189, 114, 0.45)',
  },
  homeButtonText: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.6,
  },
});

export default App;
