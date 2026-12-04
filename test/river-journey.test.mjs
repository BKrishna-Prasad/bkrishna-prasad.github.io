import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { mainCurrent, riverViewBox, sideCurrent } from '../src/components/journey/river-geometry.mjs';

const career = JSON.parse(await readFile(new URL('../src/content/journey.json', import.meta.url), 'utf8'));

function endpoints(path) {
  return path.match(/[MC][^MC]+/g).map(segment =>
    segment.slice(1).trim().split(/\s+/).slice(-2).map(Number),
  );
}

test('the selected journey has one station per experience in start-date order', () => {
  assert.deepEqual(career.map(({ id }) => id), ['ece', 'wipro', 'msc', 'amico', 'vr', 'mind', 'nma', 'epilepsy']);
  assert.deepEqual(career.map(({ start }) => start), career.map(({ start }) => start).sort());
  assert.equal(career.at(-1).dateLabel, 'Oct 2026 – Present (project)');
  assert.equal(career.at(-1).role, 'Researcher');
  assert.match(career.at(-1).description, /project context and continued independently/);
  assert.equal(career.at(-1).end, null);
  for (const { url, position } of career) {
    assert.equal(new URL(url).protocol, 'https:');
    assert.ok(position.x > 0 && position.x < riverViewBox.width);
    assert.ok(position.y > 0 && position.y < riverViewBox.height);
  }
});

test('each station meets its current and the Wipro side channel rejoins before the MSc', () => {
  const main = endpoints(mainCurrent);
  const side = endpoints(sideCurrent);
  const points = path => path.map(point => point.join(','));
  const mainPoints = points(main);
  assert.ok(mainPoints.includes(side[0].join(',')));
  assert.ok(mainPoints.includes(side.at(-1).join(',')));
  assert.ok(side[0][0] > career[0].position.x);
  assert.ok(side.at(-1)[0] < career[2].position.x);

  for (const { id, position: { x, y } } of career) {
    assert.ok((id === 'wipro' ? points(side) : mainPoints).includes(`${x},${y}`), id);
  }
});
