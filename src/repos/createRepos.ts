import type { RepoContext } from './context';
import { createEntriesRepo } from './entriesRepo';
import { createMediaRepo } from './mediaRepo';
import { createPeopleRepo } from './peopleRepo';
import { createTripsRepo } from './tripsRepo';

export function createRepos(ctx: RepoContext) {
  return {
    tripsRepo: createTripsRepo(ctx),
    mediaRepo: createMediaRepo(ctx),
    entriesRepo: createEntriesRepo(ctx),
    peopleRepo: createPeopleRepo(ctx),
    events: ctx.events,
  };
}

export type Repos = ReturnType<typeof createRepos>;
