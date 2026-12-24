import type { UUID } from '../domain/types';

export type ChangeTopic = 'trips' | 'media' | 'entries' | 'people' | 'board' | 'settings' | 'songs' | 'days';
export interface Change {
  topic: ChangeTopic;
  tripId?: UUID;
  id?: UUID;
}
export type ChangeListener = (change: Change) => void;

/**
 * Repositories emit a change after every write; hooks subscribe and re-query.
 * SYNC: changes pulled from the server will be emitted here too, so the UI
 * refreshes the same way for local and remote edits.
 */
export function createChangeEmitter() {
  const listeners = new Set<ChangeListener>();
  return {
    emit(change: Change) {
      for (const l of listeners) l(change);
    },
    subscribe(listener: ChangeListener): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
export type ChangeEmitter = ReturnType<typeof createChangeEmitter>;
