import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { photographyCollections } from '../src/lib/photography.ts';

test('albums are alphabetical and pair each photo with a smaller preview', async () => {
  const collections = await photographyCollections();
  assert.deepEqual(collections.map(({ id, photos }) => [id, photos.length, photos[0].filename]), [
    ['birmingham', 4, 'birmingham-03.jpg'], ['delhi', 3, 'delhi-01.jpg'], ['ephesus', 2, 'ephesus-02.jpg'],
    ['istanbul', 6, 'istanbul-03.jpg'], ['london', 5, 'london-04.jpg'], ['munnar', 3, 'munnar-01.jpg'],
    ['spiti', 3, 'spiti-01.jpg'], ['tirupati', 2, 'tirupati-01.jpg'],
  ]);
  for (const { id, photos } of collections) {
    for (const { filename, path, preview, width, height, alt } of photos) {
      assert.ok(alt && width > 0 && height > 0 && Math.max(width, height) <= 2400);
      assert.ok(preview?.width > 0 && preview?.height > 0 && Math.max(preview.width, preview.height) <= 800);
      assert.equal(preview.url, `/photography/${id}/preview~${filename.replace(/\.jpg$/, '.webp')}`);
      assert.ok((await stat(preview.path)).size < (await stat(path)).size);
    }
  }
});

test('captions are independent of alt text and follow the corresponding photographs', async () => {
  const albums = await photographyCollections();
  const photos = albums.flatMap(({ photos }) => photos);
  assert.equal(new Set(photos.map(({ caption }) => caption)).size, 28);
  for (const { alt, caption } of photos) {
    assert.ok(caption && caption !== alt);
  }

  const delhi = albums.find(({ id }) => id === 'delhi');
  assert.deepEqual(delhi.photos.map(({ filename, caption }) => [filename, caption]), [
    ['delhi-01.jpg', 'Bharat Mandapam'], ['delhi-03.jpg', 'Sunder Nursery'], ['delhi-02.jpg', 'Jama Masjid at night'],
  ]);
  assert.equal(delhi.photos[2].height, 1347);

  assert.equal(photos.find(({ filename }) => filename === 'istanbul-02.jpg')?.caption, 'Street art in Istanbul');
});

test('discovery handles missing covers, natural order, empty albums and preview formats', async (t) => {
  const temporaryRoot = resolve(tmpdir());
  const directory = await mkdtemp(join(temporaryRoot, 'portfolio-photography-'));
  assert.equal(dirname(resolve(directory)), temporaryRoot);
  t.after(() => rm(directory, { recursive: true, force: true }));

  const album = join(directory, 'album');
  const previews = join(album, 'previews');
  const emptyAlbum = join(directory, 'empty');
  await Promise.all([mkdir(previews, { recursive: true }), mkdir(emptyAlbum)]);
  await Promise.all([
    writeFile(join(album, 'collection.json'), JSON.stringify({ title: 'Album', cover: 'missing.jpg' })),
    writeFile(join(emptyAlbum, 'collection.json'), JSON.stringify({ title: 'Empty' })),
    writeFile(join(album, 'photo-2.jpg'), ''),
    writeFile(join(album, 'photo-10.png'), ''),
    writeFile(join(album, 'exact.webp'), ''),
    writeFile(join(previews, 'photo-2.webp'), ''),
    writeFile(join(previews, 'exact.webp'), ''),
    writeFile(join(previews, 'unmatched.webp'), ''),
  ]);

  const collections = await photographyCollections(directory);
  assert.equal(collections.length, 1);
  assert.deepEqual(collections[0].photos.map(({ filename, preview }) => [filename, preview?.filename]), [
    ['exact.webp', 'preview~exact.webp'], ['photo-2.jpg', 'preview~photo-2.webp'], ['photo-10.png', undefined],
  ]);
});
