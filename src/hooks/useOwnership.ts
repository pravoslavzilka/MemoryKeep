import { useMemo } from 'react';

import { getActor, useAuth } from '@/auth/session';
import type { UUID } from '@/domain/types';
import { canChange } from '@/repos';

/** What the signed-in account may do with things others added (the repositories enforce the same rule). */
export function useOwnership() {
  const account = useAuth((s) => s.account);
  const profiles = useAuth((s) => s.profiles);
  return useMemo(() => {
    const actor = getActor();
    return {
      /** Sign-in is on and someone is signed in. */
      signedIn: actor !== null,
      meId: actor?.id ?? null,
      /** Admin, or sign-in off. */
      isAdmin: actor ? actor.isAdmin : true,
      isAccount: (id: UUID) => actor?.isAccount(id) ?? false,
      /** May remove (or edit, for notes) something added by `ownerId`. */
      canChange: (ownerId: UUID | null) => canChange(actor, ownerId),
    };
    // getActor reads the same store; these are what it depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account, profiles]);
}
