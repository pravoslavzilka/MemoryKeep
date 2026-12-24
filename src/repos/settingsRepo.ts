import { and, eq, isNull } from 'drizzle-orm';

import { deviceSettings, people } from '../db/schema';
import type { UUID } from '../domain/types';
import type { RepoContext } from './context';
import { checkMember } from './memberCheck';

const CURRENT_MEMBER = 'currentMemberId';

/**
 * Settings of this device.
 * SYNC: never synced — e.g. "who is using this device" differs per phone.
 */
export function createSettingsRepo(ctx: RepoContext) {
  const { db } = ctx;

  async function read(key: string): Promise<string | null> {
    const row = await db
      .select({ value: deviceSettings.value })
      .from(deviceSettings)
      .where(and(eq(deviceSettings.key, key), isNull(deviceSettings.deletedAt)))
      .get();
    return row?.value ?? null;
  }

  async function write(key: string, value: string | null): Promise<void> {
    const now = ctx.clock();
    await db
      .insert(deviceSettings)
      .values({ key, value, createdAt: now, updatedAt: now, deletedAt: null })
      .onConflictDoUpdate({ target: deviceSettings.key, set: { value, updatedAt: now, deletedAt: null } });
    ctx.events.emit({ topic: 'settings' });
  }

  return {
    /** The member using this device (null if not chosen, or if that member was deleted). */
    async getCurrentMemberId(): Promise<UUID | null> {
      const id = await read(CURRENT_MEMBER);
      if (!id) return null;
      const p = await db
        .select({ id: people.id })
        .from(people)
        .where(and(eq(people.id, id), isNull(people.deletedAt)))
        .get();
      return p ? id : null;
    },

    async setCurrentMemberId(id: UUID | null): Promise<void> {
      await write(CURRENT_MEMBER, await checkMember(db, id));
    },
  };
}

export type SettingsRepo = ReturnType<typeof createSettingsRepo>;
