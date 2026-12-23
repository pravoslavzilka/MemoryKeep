import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { repairHeicPhotos } from '@/media/importQueue';
import { initRepos } from '@/repos';
import { colors, fonts } from '@/theme';

/** On web the DB file can only be held by one tab (OPFS access handle). */
function isOpenElsewhere(e: Error): boolean {
  return /Access Handle|createSyncAccessHandle|NoModificationAllowedError/i.test(e.message);
}

export default function RootLayout() {
  const [state, setState] = useState<'loading' | 'ready' | Error>('loading');

  useEffect(() => {
    initRepos().then(
      () => {
        setState('ready');
        // HEIC photos imported before HEIC conversion existed get their thumbnails now.
        void repairHeicPhotos();
      },
      (e: unknown) => setState(e instanceof Error ? e : new Error(String(e))),
    );
  }, []);

  if (state === 'loading') {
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
            <Text style={styles.title}>MemoryKeep is already open in another tab</Text>
            <Text style={styles.detail}>Close the other tab, then reload this one.</Text>
          </>
        ) : (
          <>
            <Text style={styles.title}>Could not open the local database</Text>
            <Text style={styles.detail}>{state.message}</Text>
          </>
        )}
      </View>
    );
  }
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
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
          <Stack.Screen name="trips/[tripId]/index" options={{ headerShown: false, title: 'Trip' }} />
          <Stack.Screen name="trips/[tripId]/media/[mediaId]" options={{ headerShown: false, title: 'Photo' }} />
          <Stack.Screen name="trips/new" options={{ title: 'New trip', presentation: 'modal' }} />
          <Stack.Screen name="members" options={{ title: 'Members' }} />
          <Stack.Screen name="trips/[tripId]/days/[day]" options={{ headerShown: false, title: 'Day' }} />
          <Stack.Screen
            name="trips/[tripId]/notes/[entryId]"
            options={{
              headerShown: false,
              title: 'Note',
              presentation: 'transparentModal',
              animation: 'fade',
              contentStyle: { backgroundColor: 'transparent' },
            }}
          />
          <Stack.Screen name="gallery" options={{ title: 'Trips gallery' }} />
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
