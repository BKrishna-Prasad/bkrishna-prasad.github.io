import type { APIRoute, GetStaticPaths } from 'astro';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { photographyCollections } from '../../../lib/photography';

const mime: Record<string, string> = {
  '.webp': 'image/webp', '.avif': 'image/avif', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
};

export const getStaticPaths: GetStaticPaths = async () =>
  (await photographyCollections()).flatMap(({ id, photos }) =>
    photos.flatMap(photo => photo.preview ? [photo, photo.preview] : [photo])
      .map(({ filename, path }) => ({
        params: { collection: id, file: filename },
        props: { path, format: mime[extname(filename)] },
      })));

export const GET: APIRoute = async ({ props }) => {
  const buffer = await readFile(props.path);
  return new Response(new Uint8Array(buffer), { headers: { 'Content-Type': props.format } });
};
