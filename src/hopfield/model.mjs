/** @typedef {'about' | 'work' | 'personal'} MemoryId */
/** @typedef {{id: MemoryId, bits: string}} Memory */
/** @typedef {{bits: string, energy: number, updated: number | null, changed: boolean}} Update */

// The public interface uses 0/1 strings. The Hopfield calculation uses −1/+1 states.
/** @type {ReadonlyArray<Readonly<Memory>>} */
export const memories = Object.freeze([
  Object.freeze({ id: 'about', bits: '000000111111' }),
  Object.freeze({ id: 'work', bits: '000111000111' }),
  Object.freeze({ id: 'personal', bits: '000111111000' }),
]);

export const N = 12;
const tieTolerance = 1e-10;
const maximumSweeps = 100;
const binaryPattern = new RegExp(`^[01]{${N}}$`);

/** @param {unknown} bits @returns {bits is string} */
export function isBinaryState(bits) {
  return typeof bits === 'string' && bits.length === N && binaryPattern.test(bits);
}

/** @param {string} bits */
export function fromBits(bits) {
  return Array.from(bits, bit => bit === '1' ? 1 : -1);
}

/** @param {ReadonlyArray<number>} state */
export function toBits(state) {
  return state.map(value => value === 1 ? '1' : '0').join('');
}

/** @param {string} bits @param {number} index */
export function flipBit(bits, index) {
  if (!isBinaryState(bits)) throw new Error('Enter exactly 12 binary digits.');
  if (!Number.isInteger(index) || index < 0 || index >= N) throw new RangeError('Invalid unit index.');
  const flipped = bits[index] === '1' ? '0' : '1';
  return bits.slice(0, index) + flipped + bits.slice(index + 1);
}

const patterns = memories.map(({ bits }) => fromBits(bits));

// Hebbian weights remain fixed throughout recall. Zero self-coupling permits the
// single-unit update rule to preserve or lower the energy at every attempt.
export const W = Object.freeze(patterns[0].map((_, i) => Object.freeze(
  patterns[0].map((_, j) => i === j ? 0 : patterns.reduce((sum, pattern) => sum + pattern[i] * pattern[j], 0) / N),
)));

/** @param {ReadonlyArray<number>} state */
export function energy(state) {
  let sum = 0;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) sum += W[i][j] * state[i] * state[j];
  }
  return -0.5 * sum;
}

/** @param {string} bits */
export function recall(bits) {
  if (!isBinaryState(bits)) throw new Error('Enter exactly 12 binary digits.');

  const state = fromBits(bits);
  /** @type {Update[]} */
  const trace = [{ bits, energy: energy(state), updated: null, changed: false }];
  let converged = false;

  for (let sweep = 0; sweep < maximumSweeps; sweep++) {
    let changes = 0;
    for (let i = 0; i < N; i++) {
      const field = W[i].reduce((sum, weight, j) => sum + weight * state[j], 0);
      const before = state[i];
      if (field > tieTolerance) state[i] = 1;
      else if (field < -tieTolerance) state[i] = -1;

      const changed = state[i] !== before;
      if (changed) changes++;
      trace.push({ bits: toBits(state), energy: energy(state), updated: i, changed });
    }
    if (changes === 0) {
      converged = true;
      break;
    }
  }

  const final = toBits(state);
  const match = converged ? memories.find(memory => memory.bits === final) ?? null : null;
  return { trace, converged, match, final };
}

export const memoryExample = flipBit(memories[0].bits, N - 1);
