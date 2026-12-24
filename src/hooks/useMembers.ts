import { useMemo } from 'react';

import { useAuth } from '@/auth/session';
import type { Person, UUID } from '@/domain/types';

import { useRepoQuery } from './useRepoQuery';

/** All members, the one using this device ("me": the signed-in account, if any), and a lookup by id. */
export function useMembers() {
  const accountId = useAuth((s) => s.account?.userId ?? null);
  const { data, reload } = useRepoQuery(
    async ({ peopleRepo, settingsRepo }) => {
      const [members, meId] = await Promise.all([peopleRepo.list(), settingsRepo.getCurrentMemberId()]);
      return { members, meId };
    },
    [],
    { topics: ['people', 'settings'] },
  );
  const members = useMemo(() => data?.members ?? [], [data]);
  const byId = useMemo(() => new Map<UUID, Person>(members.map((p) => [p.id, p])), [members]);
  return { members, meId: accountId ?? data?.meId ?? null, byId, loaded: data !== undefined, reload };
}
