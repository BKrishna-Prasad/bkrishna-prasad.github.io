import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

interface PhotoNote { alt?: string; caption?: string }
interface CollectionMetadata {
  title: string;
  description?: string;
  cover?: string;
  photos?: Record<string, PhotoNote>;
}

const photoName = /^[a-z0-9][a-z0-9-]*\.(webp|jpe?g|png|avif)$/;
const folderName = /^[a-z0-9][a-z0-9-]*$/;
const directory = 'src/content/photography';

async function readDirectory(path: string) {
  try {
    return await readdir(path, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

export async function photographyCollections() {
  const folders = (await readDirectory(directory))
    .filter(entry => entry.isDirectory() && folderName.test(entry.name));
  const collections = await Promise.all(folders.map(async ({ name: id }) => {
    const path = join(directory, id);
    const entries = await readDirectory(path);
    if (!entries.some(entry => entry.name === 'collection.json' && entry.isFile())) return null;
    const metadata = JSON.parse(await readFile(join(path, 'collection.json'), 'utf8')) as CollectionMetadata;
    if (!metadata.title?.trim()) throw new Error(`A collection title is required in ${path}/collection.json.`);
    const filenames = entries.filter(entry => photoName.test(entry.name) && entry.isFile()).map(entry => entry.name).sort();
    if (!filenames.length) return null;
    const cover = filenames.indexOf(metadata.cover ?? '');
    if (cover > 0) filenames.unshift(...filenames.splice(cover, 1));

    const previewDirectory = join(path, 'previews');
    const previews = new Set((await readDirectory(previewDirectory)).filter(entry => entry.isFile()).map(entry => entry.name));
    return {
      id, title: metadata.title, description: metadata.description,
      photos: filenames.map((filename, index) => ({
        filename,
        path: join(path, filename),
        url: `/photography/${id}/${filename}`,
        preview: previews.has(filename) ? {
          filename: `preview~${filename}`,
          path: join(previewDirectory, filename),
          url: `/photography/${id}/preview~${filename}`,
        } : undefined,
        alt: metadata.photos?.[filename]?.alt ?? `${metadata.title}, photograph ${index + 1}`,
        caption: metadata.photos?.[filename]?.caption ?? '',
      })),
    };
  }));
  return collections.filter(collection => collection !== null).sort((a, b) => a.title.localeCompare(b.title, 'en'));
}
