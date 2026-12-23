import { and, eq, isNull } from 'drizzle-orm';

import type { AppDb } from '../db/driver';
import { people } from '../db/schema';
import type { UUID } from '../domain/types';
import { ValidationError } from './context';

/** Returns the id if it names a live member (null passes through), else throws. */
export async function checkMember(db: AppDb, id: UUID | null | undefined): Promise<UUID | null> {
  if (id === null || id === undefined) return null;
  const row = await db
    .select({ id: people.id })
    .from(people)
    .where(and(eq(people.id, id), isNull(people.deletedAt)))
    .get();
  if (!row) throw new ValidationError(`Unknown member ${id}`);
  return id;
}
