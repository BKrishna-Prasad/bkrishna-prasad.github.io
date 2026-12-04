import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseTheme, preferencesScript } from '../src/lib/site-preferences.mjs';

const themeKey = 'portfolio-theme-v1';
const ambientKey = 'portfolio-ambient-v1';

test('the first-visit theme follows the local clock at both boundaries', () => {
  for (const [hour, expected] of [[5, 'night'], [6, 'day'], [18, 'day'], [19, 'night']]) {
    assert.equal(chooseTheme(null, hour), expected);
  }
  assert.equal(chooseTheme('day', 23), 'day');
  assert.equal(chooseTheme('night', 12), 'night');
  assert.equal(chooseTheme('sunset', 12), 'day');
});

function eventSource() {
  const listeners = new Map();
  return {
    addEventListener(type, listener) { listeners.set(type, listener); },
    emit(type, event = {}) { listeners.get(type)?.(event); },
  };
}

function mount({ hour, initial = {}, blocked = false, readOnly = false }) {
  const values = new Map(Object.entries(initial));
  const storage = {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) {
      if (readOnly) throw new Error('Storage writes unavailable');
      values.set(key, value);
    },
    removeItem(key) {
      if (readOnly) throw new Error('Storage writes unavailable');
      values.delete(key);
    },
  };
  const scene = { dataset: {} };
  const document = {
    ...eventSource(),
    documentElement: { dataset: {} },
    querySelectorAll() { return []; },
    querySelector(selector) { return selector === '[data-snowline]' ? scene : null; },
  };
  let localHour = hour;
  const browser = {
    ...eventSource(),
    document,
    get localStorage() {
      if (blocked) throw new Error('Storage access unavailable');
      return storage;
    },
    Date: class { getHours() { return localHour; } },
  };
  new Function('window', preferencesScript)(browser);
  return {
    scene,
    values,
    state: document.documentElement.dataset,
    setHour(next) { localHour = next; },
    resume() { browser.emit('pageshow', { persisted: true }); },
    click(selector) {
      document.emit('click', {
        target: { closest: query => query.split(', ').includes(selector) },
      });
    },
    updateTab(key, value) {
      if (value === null) values.delete(key);
      else values.set(key, value);
      browser.emit('storage', { key, storageArea: storage });
    },
  };
}

test('the inline bootstrap applies a valid manual preference before binding view controls', () => {
  const { state, scene } = mount({ hour: 12, initial: { [themeKey]: 'night', [ambientKey]: 'paused' } });
  assert.deepEqual(state, { theme: 'night', themeMode: 'manual', ambient: 'paused' });
  assert.equal(scene.dataset.light, 'night');
});

test('manual toggle persists across page entry and automatic mode clears it', () => {
  const first = mount({ hour: 12 });
  first.click('[data-snowline-light]');
  assert.equal(first.values.get(themeKey), 'night');
  const returned = mount({ hour: 13, initial: Object.fromEntries(first.values) });
  assert.equal(returned.state.theme, 'night');
  returned.click('[data-site-theme-auto]');
  assert.equal(returned.state.theme, 'day');
  assert.equal(returned.state.themeMode, 'auto');
  assert.ok(!returned.values.has(themeKey));
});

test('ambient settings leave the in-progress theme alone and storage events propagate preferences', () => {
  const page = mount({ hour: 18 });
  page.setHour(19);
  page.click('[data-site-ambient-toggle]');
  assert.equal(page.state.theme, 'day');
  assert.equal(page.values.get(ambientKey), 'paused');
  page.updateTab(ambientKey, null);
  assert.equal(page.state.ambient, 'running');
  assert.equal(page.state.theme, 'day');
  page.resume();
  assert.equal(page.state.theme, 'night');
  page.updateTab(themeKey, 'day');
  assert.equal(page.state.theme, 'day');
  page.updateTab(themeKey, 'invalid');
  assert.equal(page.state.theme, 'night');
  assert.equal(page.state.themeMode, 'auto');
});

test('unavailable storage preserves manual choices for the current page', () => {
  for (const options of [{ blocked: true }, { readOnly: true }]) {
    const page = mount({ hour: 12, ...options });
    page.click('[data-site-theme-toggle]');
    page.click('[data-site-ambient-toggle]');
    page.resume();
    assert.equal(page.state.theme, 'night');
    assert.equal(page.state.ambient, 'paused');
    page.click('[data-site-theme-auto]');
    assert.equal(page.state.theme, 'day');
    assert.equal(page.state.themeMode, 'auto');
  }
});
