import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bias, energy, energyRange, maxChanges, memoryPatterns, recall, states, weights,
} from '../src/snowline/recall-model.mjs';
import {
  basins, movingStates, positionBetween, ridingDepth, startingStates, stateAtPoint, statePositions,
} from '../src/snowline/recall-terrain.mjs';
import { rideMinima, sampleRide, snowlineViewBox } from '../src/snowline/profile.mjs';
import { buildJourney, sampleJourney, snowlineTiming } from '../src/snowline/playback.mjs';

test('the exact biased network converges for every binary input', () => {
  assert.equal(states.length, 128);
  assert.deepEqual(bias, [-3, 1, -3, 1, 1, 1, 1]);
  const patterns = Object.values(memoryPatterns);
  for (let i = 0; i < bias.length; i += 1) {
    for (let j = 0; j < bias.length; j += 1) {
      const expected = i === j ? 0 : patterns.reduce((sum, bits) => sum + (bits[i] === bits[j] ? 1 : -1), 0);
      assert.equal(weights[i][j], expected);
      assert.equal(weights[j][i], expected);
    }
  }

  const counts = {};
  for (const input of states) {
    const trace = recall(input);
    const first = trace[0];
    assert.deepEqual(first, { bits: input, energy: energy(input), flipped: null });
    const stable = trace.at(-1).bits;
    counts[stable] = (counts[stable] ?? 0) + 1;
    trace.forEach(({ bits, energy: currentEnergy }, i) => {
      const next = trace[i + 1];
      const spins = Array.from(bits, bit => +bit * 2 - 1);
      const fields = bias.map((offset, unit) => offset + weights[unit].reduce((sum, weight, j) => sum + weight * spins[j], 0));
      const firstUnstable = fields.findIndex((field, unit) => field * spins[unit] < 0);
      if (!next) {
        assert.equal(firstUnstable, -1, `${bits} is stable`);
        return;
      }
      assert.equal(next.flipped, firstUnstable);
      assert.deepEqual(Array.from(bits).flatMap((bit, j) => bit !== next.bits[j] ? [j] : []), [next.flipped]);
      assert.equal(next.energy - currentEnergy, 2 * spins[next.flipped] * fields[next.flipped]);
      assert.ok(next.energy < currentEnergy);
    });
  }

  assert.deepEqual(counts, { '0101100': 28, '0111000': 26, '0111011': 28, '1000100': 18, '1000111': 28 });
  assert.deepEqual(energyRange, [-26, 14]);
  assert.equal(maxChanges, 5);
  for (const pattern of patterns) {
    assert.equal(recall(pattern).length, 1);
    const mutations = Array.from(pattern, (bit, i) => pattern.slice(0, i) + (bit === '1' ? '0' : '1') + pattern.slice(i + 1));
    assert.equal(mutations.filter(bits => recall(bits).at(-1).bits === pattern).length, 6);
  }
  assert.deepEqual(recall('1111111').map(({ bits, energy }) => [bits, energy]), [
    ['1111111', 6], ['0111111', -8], ['0101111', -10], ['0101011', -12], ['0111011', -22],
  ]);
  assert.deepEqual(recall('0000000').map(({ bits, energy }) => [bits, energy]), [
    ['0000000', 4], ['1000000', 2], ['1000100', -16],
  ]);
  for (const invalid of ['0111011\n', '01110', '0111Z11', 111011, null]) {
    assert.throws(() => recall(invalid), RangeError);
    assert.throws(() => energy(invalid), RangeError);
  }
});

test('every binary state has a distinct canonical point in its actual catchment', async () => {
  const independent = await import('../src/snowline/recall-terrain.mjs?determinism');
  assert.deepEqual(independent.statePositions, statePositions);
  assert.equal(statePositions.size, 128);
  assert.equal(new Set(Array.from(statePositions.values(), ({ x }) => x)).size, 128);
  assert.equal(movingStates.length, 123);
  assert.ok(startingStates.length > 1);

  for (const minimum of rideMinima) {
    const basin = basins.find(basin => basin.id === minimum.id);
    const { x, y, z, slope } = statePositions.get(basin.root);
    assert.deepEqual([x, y, z, slope], [minimum.x, minimum.y, 0, 0]);
  }

  for (const [bits, point] of statePositions) {
    const basin = basins.find(basin => basin.root === recall(bits).at(-1).bits);
    assert.ok(point.x > basin.left && point.x < basin.right, `${bits} stays between crests`);
    assert.ok(point.y >= sampleRide(point.x).y - 1e-8, `${bits} is inside the face`);
    assert.equal(stateAtPoint(point), bits);
  }

  for (const bits of startingStates) {
    assert.ok(recall(bits).length > 1);
    assert.ok(statePositions.get(bits).y < statePositions.get(recall(bits).at(-1).bits).y - 50);
  }
});

test('every actual recall edge is downhill on the profile, cross slope and screen', () => {
  for (const bits of movingStates) {
    const from = statePositions.get(bits);
    const to = statePositions.get(recall(bits)[1].bits);
    assert.ok(to.y > from.y, `screen descent from ${bits}`);
    assert.deepEqual(positionBetween(from, to, 0), from);
    assert.deepEqual(positionBetween(from, to, 1), to);
    let last = from;

    for (let i = 1; i <= 100; i += 1) {
      const point = positionBetween(from, to, i / 100);
      assert.ok(point.y >= last.y - 1e-8, `screen descent from ${bits} at ${i}%`);
      assert.ok(point.z >= -1e-8 && point.z <= last.z + 1e-8, `cross-slope convergence from ${bits}`);
      assert.ok(point.profileY >= last.profileY - 1e-8, `profile descent from ${bits}`);
      assert.ok(point.y >= point.profileY - 1e-8 && point.y - point.profileY < 24, `inside the snow face from ${bits}`);
      last = point;
    }
  }
});

test('foreground clicks resolve to states in their catchment and reject points outside the fill', () => {
  const { width, height } = snowlineViewBox;
  for (let x = 0; x <= width; x += 8) {
    const profile = sampleRide(x);
    const basin = basins.find(({ start, right }) => x >= start && x < right) ?? basins.at(-1);
    assert.equal(stateAtPoint({ x, y: profile.y - 0.01 }), null);

    for (let y = profile.y; y <= height; y += 8) {
      assert.equal(recall(stateAtPoint({ x, y })).at(-1).bits, basin.root, `catchment at (${x}, ${y})`);
    }
  }
  assert.equal(stateAtPoint(null), null);
  assert.equal(stateAtPoint({ x: 0, y: height + 1 }), null);
  assert.equal(stateAtPoint({ x: -1, y: height }), null);
  assert.equal(stateAtPoint({ x: width + 1, y: height }), null);
  assert.equal(stateAtPoint({ x: 0, y: NaN }), null);

  const { x, y } = sampleRide(400);
  const nearRidge = stateAtPoint({ x, y: y + 1 });
  const fartherDownFace = stateAtPoint({ x, y: y + 40 });
  assert.equal(nearRidge !== fartherDownFace, ridingDepth);
});

test('the playback clock commits each state only when the skier reaches its mapped point', () => {
  for (const bits of movingStates) {
    const positions = recall(bits).map(({ bits }) => statePositions.get(bits));
    const journey = buildJourney(positions, positionBetween);
    assert.ok(journey.duration >= snowlineTiming.minTravel && journey.duration <= snowlineTiming.maxTravel);
    assert.deepEqual(sampleJourney(journey, 0, positions, positionBetween).point, positions[0]);

    for (let step = 1; step < positions.length; step += 1) {
      let before = 0;
      let after = journey.duration;
      for (let i = 0; i < 35; i += 1) {
        const time = (before + after) / 2;
        const sample = sampleJourney(journey, time, positions, positionBetween);
        if (sample.step < step) before = time;
        else after = time;
      }
      const previous = sampleJourney(journey, before, positions, positionBetween);
      const current = sampleJourney(journey, after, positions, positionBetween);
      assert.equal(previous.step, step - 1);
      assert.equal(current.step, step);
      for (const observed of [previous.point, current.point]) {
        const mapped = positions[step];
        assert.ok(Math.hypot(observed.x - mapped.x, observed.y - mapped.y) < 1e-5, `${bits} state ${step}`);
      }
    }

    const finish = sampleJourney(journey, journey.duration + 1000, positions, positionBetween);
    assert.equal(finish.complete, true);
    assert.equal(finish.step, positions.length - 1);
    assert.deepEqual(finish.point, positions.at(-1));
  }
});
