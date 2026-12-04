import { readdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

interface Dimensions { width?: number; height?: number }
interface PhotoNote extends Dimensions {
  alt?: string;
  caption?: string;
  credit?: string;
  creditUrl?: string;
  order?: number;
  preview?: Dimensions;
}
interface CollectionMetadata {
  title: string;
  description?: string;
  cover?: string;
  photos?: Record<string, PhotoNote>;
}

const photoName = /^[a-z0-9][a-z0-9-]*\.(webp|jpe?g|png|avif)$/;
const folderName = /^[a-z0-9][a-z0-9-]*$/;
const photoDirectory = 'src/content/photography';
const naturalOrder = new Intl.Collator('en', { numeric: true });
const last = Number.MAX_SAFE_INTEGER;

async function readDirectory(path: string) {
  try {
    return await readdir(path, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

export async function photographyCollections(directory = photoDirectory) {
  const folders = (await readDirectory(directory))
    .filter(entry => entry.isDirectory() && folderName.test(entry.name));
  const collections = await Promise.all(folders.map(async ({ name: id }) => {
    const path = join(directory, id);
    const entries = await readDirectory(path);
    if (!entries.some(entry => entry.name === 'collection.json' && entry.isFile())) return null;
    const metadata = JSON.parse(await readFile(join(path, 'collection.json'), 'utf8')) as CollectionMetadata;
    if (!metadata.title?.trim()) throw new Error(`A collection title is required in ${path}/collection.json.`);
    const filenames = entries
      .filter(entry => photoName.test(entry.name) && entry.isFile())
      .map(entry => entry.name)
      .sort((a, b) =>
        (metadata.photos?.[a]?.order ?? last) - (metadata.photos?.[b]?.order ?? last)
        || naturalOrder.compare(a, b) || a.localeCompare(b, 'en'));
    if (!filenames.length) return null;
    const cover = filenames.indexOf(metadata.cover ?? '');
    if (cover > 0) filenames.unshift(...filenames.splice(cover, 1));

    const previewDirectory = join(path, 'previews');
    const previews = new Set((await readDirectory(previewDirectory))
      .filter(entry => photoName.test(entry.name) && entry.isFile())
      .map(entry => entry.name));
    const webpPreviewNames = filenames.map(filename => `${filename.slice(0, -extname(filename).length)}.webp`);
    return {
      id, title: metadata.title, description: metadata.description,
      photos: filenames.map((filename, index) => {
        const note = metadata.photos?.[filename];
        const webpPreview = webpPreviewNames[index];
        const preview = previews.has(filename) ? filename : undefined;
        // A matching WebP can serve as the preview when only one image has that stem.
        const previewName = preview ?? (previews.has(webpPreview)
          && webpPreviewNames.indexOf(webpPreview) === webpPreviewNames.lastIndexOf(webpPreview) ? webpPreview : undefined);
        return {
          filename,
          path: join(path, filename),
          url: `/photography/${id}/${filename}`,
          width: note?.width,
          height: note?.height,
          preview: previewName ? {
            filename: `preview~${previewName}`,
            path: join(previewDirectory, previewName),
            url: `/photography/${id}/preview~${previewName}`,
            width: note?.preview?.width,
            height: note?.preview?.height,
          } : undefined,
          alt: note?.alt ?? `${metadata.title}, photograph ${index + 1}`,
          caption: note?.caption ?? '',
          credit: note?.credit,
          creditUrl: note?.creditUrl,
        };
      }),
    };
  }));
  return collections.filter(collection => collection !== null)
    .sort((a, b) => naturalOrder.compare(a.title, b.title) || a.id.localeCompare(b.id, 'en'));
}
