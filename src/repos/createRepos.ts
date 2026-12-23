import { createBoardRepo } from './boardRepo';
import type { RepoContext } from './context';
import { createDaysRepo } from './daysRepo';
import { createEntriesRepo } from './entriesRepo';
import { createMediaRepo } from './mediaRepo';
import { createPeopleRepo } from './peopleRepo';
import { createSearchRepo } from './searchRepo';
import { createSettingsRepo } from './settingsRepo';
import { createSongsRepo } from './songsRepo';
import { createStatsRepo } from './statsRepo';
import { createTripsRepo } from './tripsRepo';

export function createRepos(ctx: RepoContext) {
  return {
    tripsRepo: createTripsRepo(ctx),
    mediaRepo: createMediaRepo(ctx),
    entriesRepo: createEntriesRepo(ctx),
    peopleRepo: createPeopleRepo(ctx),
    boardRepo: createBoardRepo(ctx),
    settingsRepo: createSettingsRepo(ctx),
    songsRepo: createSongsRepo(ctx),
    daysRepo: createDaysRepo(ctx),
    statsRepo: createStatsRepo(ctx),
    searchRepo: createSearchRepo(ctx),
    events: ctx.events,
  };
}

export type Repos = ReturnType<typeof createRepos>;
