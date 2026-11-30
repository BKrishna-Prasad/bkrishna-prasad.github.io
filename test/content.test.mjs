import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { test } from 'node:test';

const entries = new URL('../src/content/work/', import.meta.url);
const publicDirectory = new URL('../public/', import.meta.url);
const files = (await readdir(entries)).filter((filename) => filename.endsWith('.json'));
const projects = await Promise.all(files.map(async (filename) => (
  JSON.parse(await readFile(new URL(filename, entries), 'utf8'))
)));

test('projects have distinct positions and one featured entry', () => {
  assert.equal(new Set(projects.map(({ order }) => order)).size, projects.length);
  assert.equal(projects.filter(({ featured }) => featured).length, 1);
});

for (const project of projects) {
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
