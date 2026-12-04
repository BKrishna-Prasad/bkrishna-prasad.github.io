export const memoryRegistry = Object.freeze([
  Object.freeze({ id: 'about', bits: '0111011', basinId: 'west-bowl' }),
  Object.freeze({ id: 'work', bits: '0101100', basinId: 'glacier-bowl' }),
  Object.freeze({ id: 'personal', bits: '1000111', basinId: 'east-bowl' }),
]);

export const memoryPatterns = Object.freeze(Object.fromEntries(memoryRegistry.map(({ id, bits }) => [id, bits])));
export const bias = Object.freeze([-3, 1, -3, 1, 1, 1, 1]);
const neuronCount = bias.length;

function toSpins(bits) {
  if (typeof bits !== 'string' || bits.length !== neuronCount || /[^01]/.test(bits)) {
    throw new RangeError(`Expected ${neuronCount} binary digits`);
  }
  return Array.from(bits, bit => bit === '1' ? 1 : -1);
}

const patterns = Object.values(memoryPatterns).map(toSpins);

export const weights = Object.freeze(bias.map((_, i) => Object.freeze(bias.map((_, j) =>
  i === j ? 0 : patterns.reduce((weight, pattern) => weight + pattern[i] * pattern[j], 0),
))));

export const states = Object.freeze(Array.from({ length: 2 ** neuronCount }, (_, value) =>
  value.toString(2).padStart(neuronCount, '0'),
));

function couplingField(spins, i) {
  return weights[i].reduce((sum, weight, j) => sum + weight * spins[j], 0);
}

export function energy(bits) {
  const spins = toSpins(bits);
  // Count each symmetric pair once and apply the bias separately.
  return -spins.reduce((sum, spin, i) => sum + spin * (0.5 * couplingField(spins, i) + bias[i]), 0);
}

function computeTrace(bits) {
  const trace = [Object.freeze({ bits, energy: energy(bits), flipped: null })];

  // Each actual flip restarts the scan at neuron zero. Fields of zero hold their bit.
  for (let step = 0; step < states.length; step += 1) {
    const spins = toSpins(bits);
    const flipped = spins.findIndex((spin, i) => spin * (couplingField(spins, i) + bias[i]) < 0);
    if (flipped === -1) return Object.freeze(trace);

    const bit = bits[flipped] === '1' ? '0' : '1';
    bits = bits.slice(0, flipped) + bit + bits.slice(flipped + 1);
    trace.push(Object.freeze({ bits, energy: energy(bits), flipped }));
  }

  throw new Error('Hopfield recall failed to converge');
}

const traces = new Map(states.map(bits => [bits, computeTrace(bits)]));
const energies = states.map(bits => traces.get(bits)[0].energy);
export const energyRange = Object.freeze([Math.min(...energies), Math.max(...energies)]);
export const maxChanges = Math.max(...Array.from(traces.values(), trace => trace.length - 1));

export function recall(bits) {
  const trace = traces.get(bits);
  if (!trace) throw new RangeError(`Expected ${neuronCount} binary digits`);
  return trace;
}
