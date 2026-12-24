import { randomUUID } from 'expo-crypto';

import type { UUID } from './types';

/** Device-generated UUID v4. */
export const newId = (): UUID => randomUUID();
