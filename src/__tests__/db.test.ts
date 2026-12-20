import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { deletePicture, getPicture, listPictures, putPicture } from '../lib/db';

describe('picture storage', () => {
  it('keeps pictures, lists newest first, and deletes', async () => {
    const photo = new Blob(['x'], { type: 'image/jpeg' });
    await putPicture({ id: 'a', name: 'A', createdAt: 1, source: 'photos', photo });
    await putPicture({ id: 'b', name: 'B', createdAt: 2, source: 'toy', photo });
    expect((await listPictures()).map((p) => p.id)).toEqual(['b', 'a']);
    await deletePicture('a');
    expect(await getPicture('a')).toBeUndefined();
    expect((await listPictures()).length).toBe(1);
  });
});

describe('texta colourings', () => {
  it('are kept with the picture, and can be taken off it', async () => {
    const photo = new Blob(['x'], { type: 'image/jpeg' });
    const texta = new Blob(['t'], { type: 'image/jpeg' });
    await putPicture({ id: 'p', name: 'P', createdAt: 3, source: 'toy', photo, texta });
    expect((await getPicture('p'))?.texta).toBeDefined();
    await putPicture({ ...(await getPicture('p'))!, texta: undefined });
    const rec = await getPicture('p');
    expect(rec?.texta).toBeUndefined();
    expect(rec?.photo).toBeDefined();
  });
});
