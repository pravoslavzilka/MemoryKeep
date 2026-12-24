import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { restoreSession, useAuth } from '@/auth/session';
import { LoginScreen } from '@/components/auth/LoginScreen';
import { SyncGuards } from '@/sync/guards';
import { startSync, stopSync } from '@/sync/runtime';
import { repairHeicPhotos } from '@/media/importQueue';
import { getRepos, initRepos } from '@/repos';
import { colors, fonts } from '@/theme';

/** On web the DB file can only be held by one tab (OPFS access handle). */
function isOpenElsewhere(e: Error): boolean {
  return /Access Handle|createSyncAccessHandle|NoModificationAllowedError/i.test(e.message);
}

export default function RootLayout() {
  const [state, setState] = useState<'loading' | 'ready' | Error>('loading');
  const auth = useAuth((s) => s.status);
  const profiles = useAuth((s) => s.profiles);
  const accountId = useAuth((s) => s.account?.userId ?? null);
  // Accounts become people (same id) before any screen shows, so "added by" always has a name.
  // Remembered per account, so signing in as someone else waits again.
  const [peopleFor, setPeopleFor] = useState<string | null>(null);
  const peopleReady = accountId !== null && peopleFor === accountId;
  useEffect(() => {
    if (state !== 'ready' || auth !== 'unlocked' || !accountId) return;
    let live = true;
    getRepos()
      .peopleRepo.upsertAccounts(profiles.map((p) => ({ id: p.userId, name: p.displayName })))
      .catch((e: unknown) => console.error(e))
      .finally(() => live && setPeopleFor(accountId));
    return () => {
      live = false;
    };
  }, [state, auth, profiles, accountId]);

  useEffect(() => {
    // The app is in Slovak: lets the browser use Slovak for date pickers, spelling and screen readers.
    if (Platform.OS === 'web') document.documentElement.lang = 'sk';
    void restoreSession().catch((e: unknown) => {
      console.error(e);
      useAuth.setState({ status: 'locked', account: null });
    });
    initRepos().then(
      () => {
        setState('ready');
        // HEIC photos imported before HEIC conversion existed get their thumbnails now.
        void repairHeicPhotos();
      },
      (e: unknown) => setState(e instanceof Error ? e : new Error(String(e))),
    );
  }, []);

  // Sync runs while unlocked, once accounts are people (photos need their uploader's name).
  useEffect(() => {
    if (auth === 'unlocked' && state === 'ready' && peopleReady) startSync();
    else if (auth !== 'unlocked') stopSync();
  }, [auth, state, peopleReady]);

  if (auth === 'misconfigured') {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Aplikácia nie je nastavená</Text>
        <Text style={styles.detail}>Chýba adresa servera. Správca musí doplniť nastavenia a nasadiť ju znova.</Text>
      </View>
    );
  }
  if (state === 'loading' || auth === 'checking' || (auth === 'unlocked' && state === 'ready' && !peopleReady)) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }
  if (state instanceof Error) {
    return (
      <View style={styles.center}>
        {isOpenElsewhere(state) ? (
          <>
            <Text style={styles.title}>MemoryKeep je už otvorený v inej karte</Text>
            <Text style={styles.detail}>Zatvorte druhú kartu a potom obnovte túto.</Text>
          </>
        ) : (
          <>
            <Text style={styles.title}>Nepodarilo sa otvoriť miestnu databázu</Text>
            <Text style={styles.detail}>{state.message}</Text>
          </>
        )}
      </View>
    );
  }
  // Locked: only the login screen exists. No route renders, so a deep link can't show anything;
  // after unlocking, the same URL opens.
  if (auth === 'locked') {
    return (
      <SafeAreaProvider>
        <LoginScreen />
      </SafeAreaProvider>
    );
  }
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <SyncGuards />
        <Stack
          screenOptions={{
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
            headerTitleStyle: { fontFamily: fonts.serif, fontSize: 21 },
            contentStyle: { backgroundColor: colors.bg },
            headerBackButtonDisplayMode: 'minimal',
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false, title: 'MemoryKeep' }} />
          <Stack.Screen name="trips/[tripId]/index" options={{ headerShown: false, title: 'Výlet' }} />
          <Stack.Screen name="trips/[tripId]/media/[mediaId]" options={{ headerShown: false, title: 'Fotka' }} />
          <Stack.Screen name="trips/new" options={{ title: 'Nový výlet', presentation: 'modal' }} />
          <Stack.Screen name="members" options={{ title: 'Členovia' }} />
          <Stack.Screen name="trips/[tripId]/days/[day]" options={{ headerShown: false, title: 'Deň' }} />
          <Stack.Screen
            name="trips/[tripId]/notes/[entryId]"
            options={{
              headerShown: false,
              title: 'Poznámka',
              presentation: 'transparentModal',
              animation: 'fade',
              contentStyle: { backgroundColor: 'transparent' },
            }}
          />
          <Stack.Screen name="gallery" options={{ title: 'Galéria výletov' }} />
        </Stack>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  title: { fontSize: 19, fontWeight: '600' },
  detail: { color: '#666', textAlign: 'center' },
});
