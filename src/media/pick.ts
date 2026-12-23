import * as ImagePicker from 'expo-image-picker';

import { guessMime, kindOf, type PickedFile } from './picked';

/** Native: system photo picker, originals (HEIC stays HEIC), with EXIF. */
export async function pickMedia(): Promise<PickedFile[]> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted && perm.accessPrivileges !== 'limited') return [];
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'],
    allowsMultipleSelection: true,
    selectionLimit: 0,
    exif: true,
    quality: 1,
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
  });
  if (result.canceled) return [];
  return result.assets.flatMap((a, i): PickedFile[] => {
    const name = a.fileName ?? a.uri.split('/').pop() ?? `item-${i}`;
    const mime = guessMime(name, a.mimeType ?? (a.type === 'video' ? 'video/mp4' : null));
    const kind = kindOf(mime) ?? (a.type === 'video' ? 'video' : 'photo');
    return [
      {
        key: `${i}:${a.assetId ?? a.uri}`,
        name,
        mime,
        kind,
        bytes: a.fileSize ?? 0,
        uri: a.uri,
        width: a.width || null,
        height: a.height || null,
        durationS: a.duration ? a.duration / 1000 : null,
        assetId: a.assetId ?? null,
        pickerExif: a.exif ?? null,
      },
    ];
  });
}
