import { useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AuthError, signIn, type AuthErrorCode } from '@/auth/session';
import { Button, Field, Icon, Input } from '@/components/ui';
import { colors, fonts, radius, shadow, type } from '@/theme';

const MESSAGES: Record<AuthErrorCode, string> = {
  'bad-credentials': 'Nesprávne meno alebo heslo.',
  network: 'Nepodarilo sa spojiť so serverom. Skontrolujte pripojenie a skúste to znova.',
  'not-set-up': 'Tento účet ešte nie je dokončený. Ozvite sa správcovi.',
  keys: 'Heslo sedí, ale kľúče účtu sa nepodarilo odomknúť. Ozvite sa správcovi.',
  server: 'Server teraz neodpovedá. Skúste to o chvíľu znova.',
};

export function LoginScreen() {
  const insets = useSafeAreaInsets();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  const submit = async () => {
    if (busy) return;
    if (!username.trim() || !password) {
      setError('Vyplňte meno aj heslo.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signIn(username, password, remember);
    } catch (e) {
      setError(e instanceof AuthError ? MESSAGES[e.code] : MESSAGES.server);
      if (!(e instanceof AuthError)) console.error(e);
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 40 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.brand}>
          <View style={styles.logo}>
            <Icon name="map-outline" size={30} color={colors.accent} />
          </View>
          <Text style={styles.title}>MemoryKeep</Text>
          <Text style={styles.subtitle}>Spomienky z našich výletov</Text>
        </View>

        <View style={styles.card}>
          <Field label="Používateľské meno">
            <Input
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              textContentType="username"
              placeholder="napr. anna"
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
              editable={!busy}
              autoFocus={Platform.OS === 'web'}
              accessibilityLabel="Používateľské meno"
            />
          </Field>

          <Field label="Heslo">
            <View style={styles.passwordRow}>
              <Input
                ref={passwordRef}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="current-password"
                textContentType="password"
                returnKeyType="go"
                onSubmitEditing={submit}
                editable={!busy}
                style={styles.passwordInput}
                accessibilityLabel="Heslo"
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Skryť heslo' : 'Zobraziť heslo'}
                onPress={() => setShowPassword((v) => !v)}
                style={styles.eye}
              >
                <Icon name={showPassword ? 'eye-off-outline' : 'eye-outline'} color={colors.muted} />
              </Pressable>
            </View>
          </Field>

          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: remember }}
            onPress={() => setRemember((v) => !v)}
            style={styles.remember}
            disabled={busy}
          >
            <Icon name={remember ? 'checkbox' : 'square-outline'} color={remember ? colors.accent : colors.muted} />
            <View style={styles.rememberText}>
              <Text style={styles.rememberLabel}>Zapamätať si ma na tomto zariadení</Text>
              <Text style={styles.hint}>Na cudzom počítači to nechajte vypnuté.</Text>
            </View>
          </Pressable>

          {error ? (
            <View style={styles.error} accessibilityLiveRegion="polite">
              <Icon name="alert-circle-outline" size={18} color={colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Button title={busy ? 'Odomykám…' : 'Prihlásiť sa'} variant="primary" icon="lock-open-outline" busy={busy} onPress={submit} />

          <Pressable accessibilityRole="button" onPress={() => setForgotOpen((v) => !v)} style={styles.forgot}>
            <Text style={styles.forgotText}>Zabudli ste heslo?</Text>
          </Pressable>
          {forgotOpen ? (
            <Text style={styles.hint}>
              Ozvite sa správcovi. S vaším záchranným kódom vám nastaví nové heslo a o žiadne fotky ani poznámky neprídete.
            </Text>
          ) : null}
        </View>

        <View style={styles.footer}>
          <Icon name="shield-checkmark-outline" size={16} color={colors.muted} />
          <Text style={styles.footerText}>Všetko je šifrované priamo vo vašom zariadení. Heslo ani obsah výletov server nikdy nevidí.</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, gap: 22 },
  brand: { alignItems: 'center', gap: 6 },
  logo: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  title: { fontFamily: fonts.serif, fontSize: type.xxl + 4, color: colors.text },
  subtitle: { fontSize: type.md, color: colors.muted },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 22,
    gap: 14,
    ...shadow,
  },
  passwordRow: { flexDirection: 'row', alignItems: 'center' },
  passwordInput: { flex: 1, paddingRight: 46 },
  eye: { position: 'absolute', right: 4, padding: 10 },
  remember: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  rememberText: { flex: 1, gap: 2 },
  rememberLabel: { fontSize: type.sm, color: colors.text },
  hint: { fontSize: type.xs, color: colors.muted, lineHeight: 18 },
  error: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
    backgroundColor: '#fbe9e7',
    borderRadius: radius.sm,
    padding: 10,
  },
  errorText: { flex: 1, color: colors.danger, fontSize: type.sm },
  forgot: { alignSelf: 'center', paddingVertical: 4 },
  forgotText: { color: colors.accent, fontSize: type.sm },
  footer: { flexDirection: 'row', gap: 8, maxWidth: 400, alignItems: 'flex-start' },
  footerText: { flex: 1, color: colors.muted, fontSize: type.xs, lineHeight: 18 },
});
