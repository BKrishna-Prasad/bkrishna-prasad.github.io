import { N, energy, flipBit, fromBits, isBinaryState } from './model.mjs';
import type { createRecallPlayback } from './playback.mjs';

type Playback = ReturnType<typeof createRecallPlayback>;
type State = ReturnType<Playback['getState']>;

export function bindNetworkPanel(root: HTMLElement, playback: Playback): (state: State) => void {
  const panel = root instanceof HTMLDetailsElement
    ? root
    : root.querySelector<HTMLDetailsElement>('[data-network-panel]');
  if (!panel) return () => {};

  function find<T extends Element>(data: string) {
    const element = panel?.querySelector<T>(`[data-${data}]`);
    if (!element) throw new Error(`Missing network panel element: ${data}`);
    return element;
  }

  const input = find<HTMLInputElement>('network-input');
  const bits = Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-network-bit]'));
  const presets = Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-network-memory]'));
  const routes = new Map(Array.from(panel.querySelectorAll<HTMLAnchorElement>('[data-network-route]'), (link) => [
    link.dataset.networkRoute, { label: link.textContent?.trim() ?? '', href: link.getAttribute('href') },
  ]));
  const run = find<HTMLButtonElement>('network-run');
  const pause = find<HTMLButtonElement>('network-pause');
  const step = find<HTMLButtonElement>('network-step');
  const noise = find<HTMLButtonElement>('network-noise');
  const error = find<HTMLElement>('network-error');
  const result = find<HTMLElement>('network-result');
  const resultText = find<HTMLElement>('network-result-text');
  const visit = find<HTMLAnchorElement>('network-visit');
  const announcement = find<HTMLElement>('network-announcement');
  const stateValue = find<HTMLElement>('network-state');
  const updateText = find<HTMLElement>('network-update');
  const stepCount = find<HTMLElement>('network-step-count');
  const energyValue = find<HTMLOutputElement>('network-energy');
  const energyTicks = Array.from(panel.querySelectorAll<SVGTextElement>('[data-energy-tick]'));
  const energyEnd = find<SVGTextElement>('energy-end');
  const energyLine = find<SVGPathElement>('energy-line');
  const energyPoint = find<SVGCircleElement>('energy-point');
  const edges = Array.from(panel.querySelectorAll<SVGLineElement>('[data-network-edge]'), (element) => ({
    element, from: Number(element.dataset.from), to: Number(element.dataset.to),
  }));
  const nodes = Array.from(panel.querySelectorAll<SVGGElement>('[data-network-unit]'), (element) => ({
    element, bit: element.querySelector<SVGTextElement>('[data-network-unit-bit]'),
  }));

  let previousPaint: State | undefined;
  let expanded = playback.getState().expanded;
  panel.open = expanded;

  panel.addEventListener('toggle', () => {
    if (playback.getState().expanded !== panel.open) playback.setExpanded(panel.open);
  });
  input.addEventListener('input', () => playback.setInput(input.value));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) playback.play();
  });
  for (const preset of presets) {
    preset.addEventListener('click', () => playback.setInput(preset.dataset.networkMemory ?? ''));
  }

  function toggleInputBit(index: number) {
    const value = playback.getState().input;
    if (isBinaryState(value)) playback.setInput(flipBit(value, index));
  }

  bits.forEach((button, index) => button.addEventListener('click', () => toggleInputBit(index)));
  noise.addEventListener('click', () => toggleInputBit(Math.floor(Math.random() * N)));
  run.addEventListener('click', () => playback.play());
  pause.addEventListener('click', () => playback.pause());
  step.addEventListener('click', () => playback.step());
  find('network-reset').addEventListener('click', () => playback.reset());

  function setText(element: Element, text: string) {
    if (element.textContent !== text) element.textContent = text;
  }

  function drawEnergy(values: readonly number[], current: number) {
    const min = Math.floor((Math.min(...values) - .25) * 2) / 2;
    const max = Math.ceil((Math.max(...values) + .25) * 2) / 2;
    const maxStep = values.length - 1;
    const x = (index: number) => 43 + 263 * index / Math.max(maxStep, 1);
    const y = (value: number) => 20 + 120 * (max - value) / (max - min);

    energyTicks.forEach((tick, index) => setText(tick, String(max - index * (max - min) / 2)));
    setText(energyEnd, maxStep ? String(maxStep) : '');
    energyLine.setAttribute('d', values.slice(0, current + 1).map((value, index) =>
      `${index ? 'L' : 'M'}${x(index).toFixed(2)} ${y(value).toFixed(2)}`).join(' '));
    energyPoint.setAttribute('cx', String(x(current)));
    energyPoint.setAttribute('cy', String(y(values[current])));
    energyPoint.removeAttribute('hidden');
  }

  function render(state: State) {
    if (state.expanded !== expanded) {
      expanded = state.expanded;
      panel!.open = expanded;
    }
    if (!expanded) {
      previousPaint = undefined;
      return;
    }
    if (previousPaint?.result === state.result && previousPaint.index === state.index
      && previousPaint.input === state.input && previousPaint.phase === state.phase
      && previousPaint.error === state.error && previousPaint.canVisit === state.canVisit) return;

    const validInput = isBinaryState(state.input);
    const trace = state.result?.trace;
    const frame = trace?.[state.index];
    const currentBits = frame?.bits ?? (validInput ? state.input : '');
    const updated = frame?.updated ?? null;

    if (input.value !== state.input) input.value = state.input;
    input.setAttribute('aria-invalid', String(Boolean(state.error)));
    error.hidden = !state.error;
    setText(error, state.error ?? '');
    bits.forEach((button, index) => {
      const bit = validInput ? state.input[index] : '–';
      setText(button, bit);
      button.setAttribute('aria-pressed', String(bit === '1'));
      button.disabled = !validInput;
    });
    presets.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.networkMemory === state.input)));
    noise.disabled = !validInput;
    run.disabled = state.phase === 'recalling' || state.phase === 'navigating';
    setText(run, state.phase === 'paused' ? 'Resume' : 'Recall');
    pause.disabled = state.phase !== 'recalling';
    step.disabled = state.phase === 'recalling' || state.phase === 'settled' || state.phase === 'navigating';

    nodes.forEach(({ element, bit }, index) => {
      const value = currentBits[index] ?? '–';
      element.dataset.bit = value;
      element.toggleAttribute('data-updating', updated === index);
      if (bit) setText(bit, value);
    });
    edges.forEach(({ element, to, from }) => element.toggleAttribute('data-incident', updated === to || updated === from));
    setText(stateValue, currentBits || '–');
    const update = updated === null
      ? (currentBits ? 'Initial state' : 'Awaiting valid input')
      : `Unit ${updated + 1} ${frame?.changed ? 'changed' : 'unchanged'}`;
    setText(updateText, update);

    const values = trace ? trace.map(({ energy: value }) => value) : (validInput ? [energy(fromBits(state.input))] : []);
    setText(stepCount, `Step ${state.index}`);
    const currentEnergy = values[state.index];
    setText(energyValue, currentEnergy === undefined ? 'E = –' : `E = ${currentEnergy.toFixed(3)}`);
    if (values.length) {
      drawEnergy(values, state.index);
    } else {
      energyTicks.forEach((tick) => setText(tick, ''));
      setText(energyEnd, '');
      energyLine.setAttribute('d', '');
      energyPoint.setAttribute('hidden', '');
    }

    const matched = state.result?.match;
    const complete = state.phase === 'settled' || state.phase === 'navigating' ? state.result : null;
    const destination = matched ? routes.get(matched.id) : undefined;
    let finalMessage = '';
    if (complete) {
      finalMessage = destination
        ? `Recalled ${destination.label} · ${complete.final}`
        : complete.converged
          ? `Stable state ${complete.final}. It does not match a stored memory. Reset or edit the input to try again.`
          : `Update limit reached at ${complete.final}. Edit the input and try again.`;
    }
    result.hidden = !complete;
    result.dataset.match = String(Boolean(matched));
    setText(resultText, finalMessage);
    visit.hidden = !(state.canVisit && destination?.href);
    if (destination?.href && !visit.hidden) {
      visit.href = destination.href;
      setText(visit, `Visit ${destination.label}`);
    } else {
      visit.removeAttribute('href');
    }

    if (complete) {
      setText(announcement, finalMessage);
    } else if (state.phase === 'paused') {
      setText(announcement, `Step ${state.index}. ${update}. ${energyValue.textContent}.`);
    } else if (state.phase !== previousPaint?.phase) {
      setText(announcement, state.phase === 'recalling' ? 'Recalling the input.' : '');
    }
    previousPaint = state;
  }

  panel.hidden = false;
  render(playback.getState());
  return render;
}
