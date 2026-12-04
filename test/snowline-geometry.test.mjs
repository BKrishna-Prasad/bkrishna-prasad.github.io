import assert from 'node:assert/strict';
import test from 'node:test';
import {
  projectRidePoint,
  rideLine,
  rideMinima,
  rideShelf,
  sampleRide,
  terrainShape,
} from '../src/snowline/profile.mjs';
import { scarfMotion, scarfTailPath } from '../src/snowline/skier-rig.mjs';

test('the scarf fixes both collar edges and moves farther at travel speed', () => {
  assert.equal(scarfTailPath(0, 0), scarfTailPath(Math.PI, 0));
  function tipRange(amplitude) {
    const tips = Array.from({ length: 60 }, (_, i) => {
      const path = scarfTailPath(i * 2 * Math.PI / 60, amplitude);
      assert.match(path, /^M0 0 .* 0 4 Z$/);
      return Number(path.match(/L-32 ([-\d.]+)/)[1]);
    });
    return Math.max(...tips) - Math.min(...tips);
  }
  const idleRange = tipRange(scarfMotion.idleAmplitude);
  const travelRange = tipRange(scarfMotion.travelAmplitude);
  assert.ok(idleRange > 4 && idleRange < 6);
  assert.ok(travelRange > 2.5 * idleRange && travelRange < 14);
});

test('the visible Bézier curve and the sampled riding profile share their coordinates', () => {
  const [move, ...curves] = rideLine.split(/[MC]/).filter(Boolean).map(part =>
    part.trim().split(/\s+/).map(Number),
  );
  let [startX, startY] = move;
  for (const [controlX0, controlY0, controlX1, controlY1, endX, endY] of curves) {
    for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
      const remaining = 1 - progress;
      const bezier = (start, first, second, end) =>
        remaining ** 3 * start +
        3 * remaining ** 2 * progress * first +
        3 * remaining * progress ** 2 * second +
        progress ** 3 * end;
      const x = bezier(startX, controlX0, controlX1, endX);
      const expectedY = bezier(startY, controlY0, controlY1, endY);
      const { y, slope } = sampleRide(x);
      assert.ok(Math.abs(y - expectedY) < 1e-10, `y at ${x}`);
      assert.ok(slope * (endY - startY) >= 0, `segment direction at ${x}`);
    }
    startX = endX;
    startY = endY;
  }
  assert.equal(terrainShape, `${rideLine} L1600 900 H0 Z`);
});

test('the five minima reverse from descent to ascent and the shelf keeps descending', () => {
  assert.deepEqual(rideMinima.map(({ id }) => id), [
    'shallow-west', 'west-bowl', 'glacier-bowl', 'shallow-east', 'east-bowl',
  ]);
  for (const { x, y } of rideMinima) {
    assert.deepEqual(sampleRide(x), { x, y, slope: 0 });
    assert.ok(sampleRide(x - 0.1).slope > 0);
    assert.ok(sampleRide(x + 0.1).slope < 0);
  }
  assert.ok(rideMinima.find(({ id }) => id === 'glacier-bowl').y > 680);
  for (let x = rideShelf.from; x <= rideShelf.to; x += 0.5) {
    const { slope } = sampleRide(x);
    assert.ok(slope > 0 && slope < 1, `shallow descent at ${x}`);
  }
  for (const x of [-1, 1601, Infinity, NaN]) assert.equal(sampleRide(x), null);
});

test('terrain projection accounts for the viewport transform and rejects points above or outside the fill', () => {
  const inverse = { a: 2, b: 0, c: 0, d: 2.5, e: -200, f: -50 };
  const path = {
    getScreenCTM: () => ({ inverse: () => inverse }),
    isPointInFill: ({ x, y }) => {
      const surface = sampleRide(x);
      return surface !== null && y >= surface.y && y <= 900;
    },
  };

  assert.deepEqual(projectRidePoint(path, 327, 320), sampleRide(454));
  assert.deepEqual(projectRidePoint(path, 244, 250), sampleRide(288));
  assert.equal(projectRidePoint(path, 327, 150), null);
  assert.equal(projectRidePoint(path, 50, 320), null);
  assert.equal(projectRidePoint(path, 327, 385), null);
  assert.equal(projectRidePoint(path, Infinity, 320), null);
  assert.equal(projectRidePoint({ getScreenCTM: () => null }, 327, 320), null);
});
