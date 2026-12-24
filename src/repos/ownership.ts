import type { UUID } from '../domain/types';
import { PermissionError, type Actor, type RepoContext } from './context';

/**
 * Only the person who added something may remove it (or edit it, for notes).
 * Things from before sign-in existed (no owner, or an owner without an account) can be tidied up
 * by the admin. With sign-in off (no actor) everything is allowed.
 * SYNC: the server enforces the same rule with row-level security (owner_id = auth.uid()).
 */
export function canChange(actor: Actor | null | undefined, ownerId: UUID | null): boolean {
  if (!actor) return true;
  if (ownerId === actor.id) return true;
  return actor.isAdmin && (ownerId === null || !actor.isAccount(ownerId));
}

export function assertCanChange(ctx: RepoContext, ownerId: UUID | null, what: string): void {
  if (!canChange(ctx.actor?.(), ownerId)) throw new PermissionError(`Only the person who added this ${what} can change or remove it`);
}

/** Owner of something new: the signed-in account, whatever the caller passed. */
export function ownerFor(ctx: RepoContext, requested: UUID | null | undefined): UUID | null | undefined {
  const actor = ctx.actor?.();
  return actor ? actor.id : requested;
}

/** Admin-only actions (deleting a whole trip or a member) when sign-in is on. */
export function assertAdmin(ctx: RepoContext, what: string): void {
  const actor = ctx.actor?.();
  if (actor && !actor.isAdmin) throw new PermissionError(`Only the admin can ${what}`);
}
