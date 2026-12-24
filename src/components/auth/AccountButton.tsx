import { signOut, useAuth } from '@/auth/session';
import { IconButton } from '@/components/ui';
import { confirm } from '@/lib/confirm';

/** Account icon: shows who is signed in and offers to sign out. Hidden when sign-in is off (local dev). */
export function AccountButton({ background }: { background?: string }) {
  const account = useAuth((s) => s.account);
  if (!account) return null;
  const onPress = async () => {
    const ok = await confirm(
      'Odhlásiť sa?',
      `Ste prihlásení ako ${account.displayName} (${account.username}). Po odhlásení bude treba znova zadať heslo.`,
    );
    if (ok) await signOut();
  };
  return <IconButton icon="person-circle-outline" label="Účet a odhlásenie" onPress={onPress} background={background} />;
}
