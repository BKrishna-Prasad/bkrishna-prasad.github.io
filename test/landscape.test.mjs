import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  basinIds, basins, terrainExtent, terrainHeight, terrainNormal, traceDescent,
} from '../src/landscape/terrain.ts';

for (const id of basinIds) {
  test(id + ' has a downhill descent enclosed by rising slopes', () => {
    const { path, basin } = traceDescent(basins[id].start);
    const floor = path.at(-1);
    const height = terrainHeight(...floor);
    assert.equal(basin, id);
    assert.ok(terrainHeight(...path[0]) - height > 0.28, 'visible relief');
    for (let sample = 0; sample < 12; sample++) {
      const angle = sample * Math.PI / 6;
      const rim = terrainHeight(floor[0] + 0.16 * Math.cos(angle), floor[1] + 0.16 * Math.sin(angle));
      assert.ok(rim > height + 0.04, 'rising basin slopes');
    }
    for (const point of path) {
      const normal = terrainNormal(...point);
      assert.ok(normal[1] > 0);
      assert.ok(Math.abs(Math.hypot(...normal) - 1) < 1e-12);
    }
  });
}

test('arbitrary drops stay on the terrain and move downhill', () => {
  const found = new Set();
  for (let row = -9; row <= 9; row++) {
    for (let column = -11; column <= 11; column++) {
      const start = [column / 10, row / 10];
      const { path, basin } = traceDescent(start);
      assert.deepEqual(path[0], start);
      if (basin) found.add(basin);
      for (const [index, [x, z]] of path.entries()) {
        assert.ok(Math.abs(x) < terrainExtent.x && Math.abs(z) < terrainExtent.z);
        if (index) assert.ok(terrainHeight(x, z) < terrainHeight(...path[index - 1]));
      }
    }
  }
  assert.deepEqual(found, new Set(basinIds));
  for (const id of basinIds) assert.equal(traceDescent(basins[id].start).basin, id);
});
