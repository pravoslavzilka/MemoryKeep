import { guessMime, kindOf, type PickedFile } from './picked';

/**
 * Web: a plain <input type="file" multiple>. (expo-image-picker's web picker rejects the
 * whole selection when a browser reports no MIME type, e.g. for .heic, and decodes every
 * image up front.)
 */
export function pickMedia(): Promise<PickedFile[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'image/*,video/*,.heic,.heif,.mov';
    input.style.display = 'none';
    let settled = false;
    const done = (files: PickedFile[]) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => {
      const files = Array.from(input.files ?? []);
      const picked = files.flatMap((f, i): PickedFile[] => {
        const mime = guessMime(f.name, f.type);
        const kind = kindOf(mime);
        if (!kind) return [];
        return [
          {
            key: `${i}:${f.name}:${f.size}`,
            name: f.name,
            mime,
            kind,
            bytes: f.size,
            uri: '',
            blob: f,
            lastModified: f.lastModified || null,
          },
        ];
      });
      done(picked);
    });
    input.addEventListener('cancel', () => done([]));
    document.body.appendChild(input);
    input.click();
  });
}
