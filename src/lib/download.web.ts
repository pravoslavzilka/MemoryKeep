// Web: hands the stored file to the browser as a download.
import type { Media } from '@/domain/types';
import { getRepos } from '@/repos';

import { downloadName, type DownloadKind } from './download.types';

export { isHeic, type DownloadKind } from './download.types';

export async function downloadMedia(media: Media, kind: DownloadKind = 'original'): Promise<string> {
  const blob = await getRepos().mediaRepo.readVariant(media.id, kind === 'original' ? 'original' : 'preview');
  if (!blob) throw new Error('Tento súbor nie je na tomto zariadení dostupný.');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = downloadName(media, kind);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'Sťahovanie sa začalo';
}
