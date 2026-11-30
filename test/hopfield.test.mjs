import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flipBit, memories, N, recall, W } from '../src/hopfield/model.mjs';
import { createRecallPlayback } from '../src/hopfield/playback.mjs';

test('fixed weights are symmetric with no self-connections', () => {
  for (let i = 0; i < N; i++) {
    assert.equal(W[i][i], 0);
    for (let j = 0; j < N; j++) assert.equal(W[i][j], W[j][i]);
  }
});

test('stored memories and all 36 single-bit corruptions recall exactly', () => {
  for (const memory of memories) {
    assert.equal(recall(memory.bits).match, memory);
    for (let i = 0; i < N; i++) assert.equal(recall(flipBit(memory.bits, i)).match, memory);
  }
  assert.throws(() => recall('00000011111'), /exactly 12/);
  assert.throws(() => recall('00000011111x'), /exactly 12/);
});

test('all 4,096 inputs match the reference counts and preserve monotonic energy', () => {
  const counts = { about: 0, work: 0, personal: 0, unmapped: 0 };
  for (let bits = 0; bits < 2 ** N; bits++) {
    const input = bits.toString(2).padStart(N, '0');
    const result = recall(input);
    assert.equal(result.converged, true);
    assert.deepEqual(result.trace[0], { bits: input, energy: result.trace[0].energy, updated: null, changed: false });
    assert.equal((result.trace.length - 1) % N, 0);
    assert.ok(result.trace.slice(-N).every(step => !step.changed));
    for (let i = 1; i < result.trace.length; i++) {
      const previous = result.trace[i - 1];
      const current = result.trace[i];
      assert.equal(current.updated, (i - 1) % N);
      assert.equal(current.bits, current.changed ? flipBit(previous.bits, current.updated) : previous.bits);
      assert.ok(current.energy <= previous.energy + 1e-9);
    }
    counts[result.match?.id ?? 'unmapped']++;
  }
  assert.deepEqual(counts, { about: 432, work: 740, personal: 660, unmapped: 2264 });
});

function setupPlayback() {
  let now = 0;
  let nextId = 0;
  const timers = new Map();
  const routes = [];
  const playback = createRecallPlayback({
    onNavigate: match => routes.push(match.id),
    compactDuration: 1500,
    expandedInterval: 110,
    settleDelay: 120,
    scheduling: {
      now: () => now,
      setTimeout(callback, delay) {
        const id = nextId++;
        timers.set(id, { callback, due: now + delay });
        return id;
      },
      clearTimeout: id => timers.delete(id),
    },
  });

  function advance(ms) {
    const end = now + ms;
    while (timers.size > 0) {
      const [id, timer] = [...timers].sort(([, a], [, b]) => a.due - b.due)[0];
      if (timer.due > end) break;
      now = timer.due;
      timers.delete(id);
      timer.callback();
    }
    now = end;
  }

  return { playback, routes, advance };
}

test('compact basin selections play a corrupt seed and navigate by exact match after settling', () => {
  for (const memory of memories) {
    const { playback, routes, advance } = setupPlayback();
    playback.selectBasin(memory.id);
    assert.equal(playback.getState().input, flipBit(memory.bits, N - 1));
    assert.equal(playback.getState().canOpenNow, true);
    advance(750);
    assert.ok(playback.getState().progress > 0 && playback.getState().progress < 1);
    assert.equal(playback.getState().result.match, memory);
    advance(750);
    assert.equal(playback.getState().phase, 'settled');
    assert.deepEqual(routes, []);
    advance(120);
    assert.deepEqual(routes, [memory.id]);
  }
});

test('opening the disclosure permanently opts out of automatic navigation for that run', () => {
  for (const openAt of [200, 1500]) {
    const { playback, routes, advance } = setupPlayback();
    playback.selectBasin('about');
    advance(openAt);
    playback.setExpanded(true);
    playback.setExpanded(false);
    advance(2000);
    assert.equal(playback.getState().phase, 'settled');
    assert.equal(playback.getState().canVisit, true);
    playback.openNow();
    assert.deepEqual(routes, []);
  }
});

test('manual stepping, pause, and replay expose the complete recognised trace without navigating', () => {
  const { playback, routes, advance } = setupPlayback();
  playback.setExpanded(true);
  playback.setInput('010101010101');
  playback.step();
  assert.equal(playback.getState().phase, 'paused');
  assert.equal(playback.getState().index, 1);
  playback.play();
  advance(220);
  playback.pause();
  advance(1000);
  assert.equal(playback.getState().index, 3);
  playback.play();
  advance(3000);
  const settled = playback.getState();
  assert.equal(settled.index, settled.result.trace.length - 1);
  assert.equal(settled.result.match.id, 'work');
  assert.equal(settled.canVisit, true);
  assert.deepEqual(routes, []);
});

test('invalid and unmapped input never opens a route', () => {
  const { playback, routes, advance } = setupPlayback();
  playback.setInput('10x');
  playback.step();
  assert.equal(playback.getState().input, '10x');
  assert.equal(playback.getState().error, 'Enter exactly 12 binary digits.');
  playback.setInput('000000000000');
  playback.play();
  advance(3000);
  const settled = playback.getState();
  assert.equal(settled.result.final, '111000000000');
  assert.equal(settled.result.match, null);
  assert.equal(settled.canVisit, false);
  assert.deepEqual(routes, []);
});

test('reduced motion computes compact recall without waiting or automatically visiting', () => {
  const { playback, routes, advance } = setupPlayback();
  playback.selectBasin('personal');
  advance(400);
  playback.setReducedMotion(true);
  assert.equal(playback.getState().phase, 'settled');
  assert.equal(playback.getState().result.match.id, 'personal');
  assert.equal(playback.getState().canVisit, true);
  advance(2000);
  assert.deepEqual(routes, []);
});

test('cancel, reset and dispose clear pending navigation, while Open now uses computed recall', () => {
  const { playback, routes, advance } = setupPlayback();
  playback.selectBasin('about');
  advance(1500);
  playback.cancel();
  advance(200);
  playback.selectBasin('personal');
  playback.reset();
  assert.equal(playback.getState().input, memories[0].bits);
  advance(2000);
  playback.selectBasin('work');
  playback.openNow();
  assert.deepEqual(routes, ['work']);

  const last = setupPlayback();
  last.playback.selectBasin('personal');
  last.playback.dispose();
  last.playback.openNow();
  last.advance(3000);
  assert.deepEqual(last.routes, []);
});
