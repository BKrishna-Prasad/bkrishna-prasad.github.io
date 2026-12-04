import assert from 'node:assert/strict';
import { open, readdir, readFile, stat } from 'node:fs/promises';
import { test } from 'node:test';

const entries = new URL('../src/content/work/', import.meta.url);
const publicDirectory = new URL('../public/', import.meta.url);
const files = (await readdir(entries)).filter((filename) => filename.endsWith('.json'));
const projects = await Promise.all(files.map(async (filename) => ({
  id: filename.slice(0, -5),
  ...JSON.parse(await readFile(new URL(filename, entries), 'utf8')),
})));
projects.sort((first, second) => first.order - second.order);

test('selected projects and their galleries follow the editorial order', () => {
  assert.deepEqual(projects.map(({ id, order }) => [id, order]), [
    ['psilocybin', 0], ['microns', 1], ['learning', 2], ['epilepsy', 3], ['hardware', 4],
  ]);
  assert.deepEqual(projects.map(({ figures }) => figures.map(({ detail }) => detail.src.split('/').at(-1))), [
    ['figure-1-2800.webp'],
    ['01-neuron-morphologies.png', '02-spatial-microcircuit.png', 'recurrent-voltage.webp'],
    ['01-representational-geometry.png', '02-learning-performance.png'],
    ['01-epileptor-regional-dynamics.png', '02-simulated-seizure-recordings.png'],
    ['01-relu-rtl-schematic.png', '02-convolution-rtl-schematic.png', '03-convolution-simulation.png'],
  ]);
});

for (const project of projects) {
  test(`${project.title} has three distinct keywords`, () => {
    assert.equal(project.keywords.length, 3);
    assert.equal(new Set(project.keywords.map((keyword) => keyword.trim().toLowerCase())).size, 3);
    assert.ok(project.keywords.every((keyword) => keyword.trim()));
  });

  test(`${project.title} references readable local figure files`, async () => {
    for (const { display, detail } of project.figures) {
      for (const image of [...display, detail]) {
        assert.match(image.src, /^\/images\/[a-z0-9/-]+\.(webp|png|jpg)$/);
        const file = await stat(new URL(image.src.slice(1), publicDirectory));
        assert.ok(file.isFile() && file.size > 0, image.src);
      }
      assert.deepEqual(display.map(({ width }) => width), [...new Set(display.map(({ width }) => width))].sort((a, b) => a - b));
      assert.ok(detail.width >= display[display.length - 1].width);
    }
  });
}

test('project document links reference local PDF files and use the PDF icon', async () => {
  const documents = projects.flatMap(({ links }) => links.filter(({ url }) => url.startsWith('/documents/')));
  assert.ok(documents.some(({ url }) => url === '/documents/seizure-dynamics-presentation.pdf'));
  assert.ok(documents.some(({ url, noreferrer }) =>
    url === '/documents/cnn-hardware-implementation-thesis-excerpt.pdf' && noreferrer));
  for (const { url, icon } of documents) {
    assert.match(url, /^\/documents\/[a-z0-9-]+\.pdf$/);
    assert.equal(icon, 'file-pdf');
    const document = await open(new URL(url.slice(1), publicDirectory));
    try {
      const magic = Buffer.alloc(5);
      await document.read(magic);
      assert.equal(magic.toString('ascii'), '%PDF-', url);
    } finally {
      await document.close();
    }
  }
});
