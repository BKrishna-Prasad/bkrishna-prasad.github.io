import { flipBit, isBinaryState, memories, N, recall } from './model.mjs';

/** @typedef {'idle' | 'recalling' | 'paused' | 'settled' | 'navigating'} Phase */
/** @typedef {'compact' | 'manual' | null} Mode */
/** @typedef {ReturnType<typeof recall>} RecallResult */
/** @typedef {NonNullable<RecallResult['match']>} Memory */
/**
 * @typedef {object} PlaybackState
 * @property {Phase} phase
 * @property {Mode} mode
 * @property {string} input
 * @property {RecallResult | null} result
 * @property {number} index Index of the current attempted update, with the initial state at zero.
 * @property {number} progress Continuous position in compact playback, between zero and one.
 * @property {boolean} expanded
 * @property {boolean} motionReduced
 * @property {string | null} error
 * @property {boolean} canOpenNow
 * @property {boolean} canVisit
 */
/**
 * @typedef {object} Scheduling
 * @property {() => number} now
 * @property {(callback: () => void, delay: number) => ReturnType<typeof setTimeout>} setTimeout
 * @property {(timer: ReturnType<typeof setTimeout>) => void} clearTimeout
 */
/**
 * @typedef {object} PlaybackOptions
 * @property {(state: PlaybackState) => void} [onChange]
 * @property {(match: Memory) => void} [onNavigate]
 * @property {string} [defaultInput]
 * @property {number} [compactDuration]
 * @property {number} [expandedInterval]
 * @property {number} [settleDelay]
 * @property {Scheduling} [scheduling]
 */

/** @type {Scheduling} */
const browserScheduling = {
  now: () => performance.now(),
  setTimeout: (callback, delay) => setTimeout(callback, delay),
  clearTimeout: timer => clearTimeout(timer),
};

/** @param {PlaybackOptions} [options] */
export function createRecallPlayback({
  onChange = () => {},
  onNavigate = () => {},
  defaultInput = memories[0].bits,
  compactDuration = 1500,
  expandedInterval = 110,
  settleDelay = 120,
  scheduling = browserScheduling,
} = {}) {
  /** @type {PlaybackState} */
  let state = {
    phase: 'idle', mode: null, input: defaultInput, result: null, index: 0, progress: 0,
    expanded: false, motionReduced: false, error: null, canOpenNow: false, canVisit: false,
  };
  let autoVisit = false;
  let disposed = false;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null;

  /** @param {Partial<PlaybackState>} patch */
  function publish(patch) {
    if (disposed) return;
    state = { ...state, ...patch };
    const hasMatch = Boolean(state.result?.match);
    state.canOpenNow = hasMatch && autoVisit && (state.phase === 'recalling' || state.phase === 'settled');
    state.canVisit = hasMatch && !autoVisit && state.phase === 'settled';
    onChange(state);
  }

  function clearPending() {
    if (timer === null) return;
    scheduling.clearTimeout(timer);
    timer = null;
  }

  /** @param {() => void} callback @param {number} delay */
  function schedule(callback, delay) {
    if (disposed) return;
    timer = scheduling.setTimeout(() => {
      timer = null;
      if (!disposed) callback();
    }, delay);
  }

  function navigate() {
    if (disposed || !state.canOpenNow || !state.result?.match) return;
    const match = state.result.match;
    clearPending();
    autoVisit = false;
    publish({ phase: 'navigating' });
    onNavigate(match);
  }

  /** @param {Partial<PlaybackState>} [patch] */
  function settle(patch = {}) {
    if (!state.result) return;
    clearPending();
    publish({ ...patch, phase: 'settled', index: state.result.trace.length - 1, progress: 1 });
    if (state.canOpenNow) schedule(navigate, settleDelay);
  }

  function schedulePlayback() {
    if (!state.result || state.phase !== 'recalling') return;
    const lastIndex = state.result.trace.length - 1;

    if (state.mode === 'compact') {
      const start = scheduling.now() - state.progress * compactDuration;
      function frame() {
        const elapsed = scheduling.now() - start;
        if (elapsed >= compactDuration) {
          settle();
          return;
        }
        const progress = elapsed / compactDuration;
        publish({ index: Math.floor(progress * lastIndex), progress });
        if (state.phase === 'recalling') schedule(frame, Math.min(16, compactDuration - elapsed));
      }
      schedule(frame, Math.min(16, compactDuration * (1 - state.progress)));
      return;
    }

    function advance() {
      const index = state.index + 1;
      if (index >= lastIndex) {
        settle();
        return;
      }
      publish({ index, progress: index / lastIndex });
      if (state.phase === 'recalling') schedule(advance, expandedInterval);
    }
    schedule(advance, expandedInterval);
  }

  /** @param {string} value @param {Exclude<Mode, null>} mode @param {Phase} phase */
  function prepare(value, mode, phase) {
    clearPending();
    const input = value.trim();
    if (!isBinaryState(input)) {
      autoVisit = false;
      publish({ phase: 'idle', mode: null, result: null, index: 0, progress: 0, error: 'Enter exactly 12 binary digits.' });
      return false;
    }

    const result = recall(input);
    autoVisit = mode === 'compact' && !state.expanded && !state.motionReduced && Boolean(result.match);
    publish({ phase, mode, input, result, index: 0, progress: 0, error: null });
    return true;
  }

  function clearRun(input = state.input) {
    clearPending();
    autoVisit = false;
    publish({ phase: 'idle', mode: null, input, result: null, index: 0, progress: 0, error: null });
  }

  return {
    getState: () => state,
    /** @param {string} bits */
    setInput(bits) { clearRun(bits); },
    /** @param {string} id */
    selectBasin(id) {
      if (disposed || state.phase === 'navigating') return;
      const memory = memories.find(candidate => candidate.id === id);
      if (!memory) return;
      const mode = state.expanded ? 'manual' : 'compact';
      if (!prepare(flipBit(memory.bits, N - 1), mode, 'recalling')) return;
      if (state.motionReduced && mode === 'compact') settle();
      else schedulePlayback();
    },
    /** @param {boolean} expanded */
    setExpanded(expanded) {
      if (expanded === state.expanded) return;
      // Inspecting a run is a one-way opt-out from its automatic navigation.
      if (expanded && autoVisit) {
        autoVisit = false;
        if (state.phase === 'settled') clearPending();
      }
      publish({ expanded });
    },
    /** @param {boolean} motionReduced */
    setReducedMotion(motionReduced) {
      if (motionReduced === state.motionReduced) return;
      if (motionReduced) {
        autoVisit = false;
        if (state.mode === 'compact' && state.result && state.phase !== 'navigating') {
          settle({ motionReduced });
          return;
        }
      }
      publish({ motionReduced });
    },
    play() {
      if (disposed || state.phase === 'recalling' || state.phase === 'navigating') return;
      if (state.phase === 'paused' && state.result) publish({ phase: 'recalling' });
      else if (!prepare(state.input, 'manual', 'recalling')) return;
      if (state.motionReduced) settle();
      else schedulePlayback();
    },
    pause() {
      if (state.phase !== 'recalling') return;
      clearPending();
      publish({ phase: 'paused' });
    },
    step() {
      if (disposed || state.phase === 'settled' || state.phase === 'navigating') return;
      clearPending();
      autoVisit = false;
      if (!state.result && !prepare(state.input, 'manual', 'paused')) return;
      const lastIndex = state.result.trace.length - 1;
      const index = state.index + 1;
      if (index >= lastIndex) settle({ mode: 'manual' });
      else publish({ phase: 'paused', mode: 'manual', index, progress: index / lastIndex });
    },
    reset() { clearRun(defaultInput); },
    cancel() { clearRun(); },
    openNow: navigate,
    dispose() {
      clearPending();
      disposed = true;
    },
  };
}
