import { energyRange, maxChanges } from './recall-model.mjs';

export type RecallStep = { bits: string; energy: number; flipped: number | null };

type MemoryDisplay = { running: boolean; status: string; pending: boolean };

const chart = { left: 33, right: 229, top: 12, bottom: 86 };
const [minimumEnergy, maximumEnergy] = energyRange;

export function energyX(step: number) {
  return chart.left + (chart.right - chart.left) * step / maxChanges;
}

export function energyY(energy: number) {
  const fraction = (maximumEnergy - energy) / (maximumEnergy - minimumEnergy);
  return chart.top + fraction * (chart.bottom - chart.top);
}

export function energyLabel(energy: number) {
  return energy < 0 ? `−${-energy}` : String(energy);
}

export function renderMemory(scene: HTMLElement, history: readonly RecallStep[], options: MemoryDisplay) {
  const drawer = scene.querySelector<HTMLElement>('[data-memory-drawer]');
  const state = history.at(-1);
  if (!drawer || !state) return;

  drawer.dataset.recalling = String(options.running);
  drawer.querySelectorAll<HTMLButtonElement>('[data-bit]').forEach((button, index) => {
    const value = state.bits[index];
    button.textContent = value;
    button.setAttribute('aria-pressed', String(value === '1'));
  });
  drawer.querySelectorAll<SVGGElement>('[data-memory-node]').forEach((node, index) => {
    const value = state.bits[index];
    node.dataset.value = value;
    node.toggleAttribute('data-changed', state.flipped === index);
    node.querySelector('text')!.textContent = value;
  });

  const networkDescription = drawer.querySelector('[data-memory-network-description]')!;
  const change = state.flipped === null ? '' : ` Neuron ${state.flipped + 1} just changed.`;
  networkDescription.textContent = `Current state ${state.bits.split('').join(' ')}.${change} Solid links are positive weights and dashed links are negative weights.`;

  const positions = history.map(({ energy }, step) => [energyX(step), energyY(energy)]);
  const trace = positions.map(([x, y], index) => index === 0 ? `M${x} ${y}` : `H${x}V${y}`).join(' ');
  drawer.querySelector('[data-memory-energy-trace]')!.setAttribute('d', trace);
  drawer.querySelectorAll<SVGCircleElement>('[data-memory-energy-point]').forEach((circle, step) => {
    const position = positions[step];
    circle.setAttribute('visibility', position ? 'visible' : 'hidden');
    if (position) {
      circle.setAttribute('cx', String(position[0]));
      circle.setAttribute('cy', String(position[1]));
    }
    circle.toggleAttribute('data-current', step === positions.length - 1);
  });
  drawer.querySelector('[data-memory-energy]')!.textContent = `E = ${energyLabel(state.energy)}`;
  drawer.querySelector('[data-memory-energy-description]')!.textContent = history
    .map(({ energy }, step) => `Step ${step}: ${energyLabel(energy)}.`)
    .join(' ');

  const outcome = drawer.querySelector('[data-memory-status]')!;
  if (outcome.textContent !== options.status) outcome.textContent = options.status;
  drawer.querySelector<HTMLButtonElement>('[data-snowline-action="stay"]')!.hidden = !options.pending;
}
