import { describe, expect, it } from 'vitest';

import { interpretExif } from './exif';
import { guessMime, isHeic, kindOf } from './picked';

describe('interpretExif', () => {
  it('uses OffsetTimeOriginal for the instant and keeps the offset', () => {
    const r = interpretExif({ DateTimeOriginal: '2026:07:14 18:31:00', OffsetTimeOriginal: '+09:00' }, null);
    expect(r).toMatchObject({ takenAt: '2026-07-14T09:31:00.000Z', tzOffsetMin: 540, source: 'exif' });
  });

  it('derives the offset from GPS UTC time when no offset tag exists', () => {
    const r = interpretExif({ DateTimeOriginal: '2026:07:14 14:05:10', GPSDateStamp: '2026:07:14', GPSTimeStamp: [12, 5, 9] }, null);
    expect(r).toMatchObject({ takenAt: '2026-07-14T12:05:10.000Z', tzOffsetMin: 120 });
  });

  it('reads GPS in degrees/minutes/seconds with hemisphere refs', () => {
    const r = interpretExif({ GPSLatitude: [33, 51, 54], GPSLatitudeRef: 'S', GPSLongitude: [151, 12, 36], GPSLongitudeRef: 'E' }, null);
    expect(r.location!.lat).toBeCloseTo(-33.865, 3);
    expect(r.location!.lon).toBeCloseTo(151.21, 2);
  });

  it('understands iOS picker EXIF dictionaries and rational strings', () => {
    const r = interpretExif(
      {
        '{Exif}': { DateTimeOriginal: '2026:01:02 10:00:00', OffsetTimeOriginal: '-05:00' },
        '{GPS}': { Latitude: 40.7, LatitudeRef: 'N', Longitude: '74/1,0/1,0/1', LongitudeRef: 'W' },
      },
      null,
    );
    expect(r).toMatchObject({ takenAt: '2026-01-02T15:00:00.000Z', tzOffsetMin: -300, location: { lat: 40.7, lon: -74 } });
  });

  it('falls back to the file date (estimated) and ignores placeholder dates and 0,0 GPS', () => {
    const r = interpretExif({ DateTimeOriginal: '0000:00:00 00:00:00', GPSLatitude: 0, GPSLongitude: 0 }, Date.UTC(2026, 6, 1));
    expect(r).toMatchObject({ takenAt: '2026-07-01T00:00:00.000Z', source: 'file', tzOffsetMin: null, location: null });
    expect(interpretExif(null, null)).toMatchObject({ takenAt: null, source: null });
  });

  it('without an offset, keeps tz unknown and reads wall time in device tz', () => {
    const r = interpretExif({ DateTimeOriginal: '2026:07:14 18:31:00' }, null);
    expect(r.tzOffsetMin).toBeNull();
    const d = new Date(r.takenAt!);
    expect([d.getHours(), d.getMinutes()]).toEqual([18, 31]);
  });
});

describe('picked files', () => {
  it('guesses mime types browsers leave empty', () => {
    expect(guessMime('IMG_1234.HEIC', '')).toBe('image/heic');
    expect(guessMime('clip.MOV', 'application/octet-stream')).toBe('video/quicktime');
    expect(guessMime('x.jpg', 'image/jpeg')).toBe('image/jpeg');
    expect(kindOf('video/mp4')).toBe('video');
    expect(kindOf('application/pdf')).toBeNull();
    expect(isHeic({ mime: 'image/jpeg', name: 'a.heic' })).toBe(true);
  });
});
