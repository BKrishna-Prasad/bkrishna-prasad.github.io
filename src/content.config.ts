import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const figureImage = z.object({
  src: z.string().regex(/^\/images\/[a-z0-9/-]+\.(webp|png|jpg)$/),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
const source = z.object({ label: z.string().min(1), url: z.url({ protocol: /^https$/ }) });
const action = z.object({
  label: z.string().min(1),
  url: z.union([z.url({ protocol: /^https$/ }), z.string().regex(/^\/documents\/[a-z0-9-]+\.pdf$/)]),
  icon: z.enum(['book-open', 'github', 'file-pdf']),
  noreferrer: z.boolean().optional(),
});

const work = defineCollection({
  loader: glob({ base: './src/content/work', pattern: '*.json' }),
  schema: z.object({
    title: z.string().min(1),
    summary: z.string().min(1),
    context: z.string().min(1),
    order: z.number().int().nonnegative(),
    keywords: z.array(z.string().min(1)).length(3),
    links: z.array(action),
    figures: z.array(z.object({
      label: z.string().min(1),
      display: z.array(figureImage).min(1),
      detail: figureImage,
      alt: z.string().min(1),
      caption: z.string().min(1),
      source: source.optional(),
    })).min(1),
    credit: z.string().min(1).optional(),
    sources: z.array(source).default([]),
  }),
});

export const collections = { work };
