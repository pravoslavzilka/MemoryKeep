// iOS / Android: saves the stored file to the phone's photo library.
import { Asset, requestPermissionsAsync } from 'expo-media-library';

import type { Media } from '@/domain/types';
import { getRepos } from '@/repos';

import type { DownloadKind } from './download.types';

export { isHeic, type DownloadKind } from './download.types';

export async function downloadMedia(media: Media, kind: DownloadKind = 'original'): Promise<string> {
  const found = await getRepos().mediaRepo.getVariantUrl(media.id, [kind === 'original' ? 'original' : 'preview']);
  if (!found) throw new Error('Tento súbor nie je na tomto zariadení dostupný.');
  const { status } = await requestPermissionsAsync(true);
  if (status !== 'granted') throw new Error('Povoľte MemoryKeep pridávať fotky, aby sa dala uložiť.');
  await Asset.create(found.url);
  return 'Uložené do vašich fotiek';
}
