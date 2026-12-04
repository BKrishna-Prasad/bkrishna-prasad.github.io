import { memoryRegistry, recall, states } from './recall-model.mjs';
import { rideMinima, ridePeaks, sampleRide, snowlineViewBox } from './profile.mjs';

export const stableBasins = Object.freeze({
  ...Object.fromEntries(memoryRegistry.map(({ bits, basinId }) => [bits, basinId])),
  '1000100': 'shallow-west',
  '0111000': 'shallow-east',
});

// The riding profile and picking are horizontal-only when depth is disabled.
export const ridingDepth = false;
const depthLimit = ridingDepth ? 0.48 : 0;
const crossSlope = 16;
const projectionScale = 54;
const depthOffset = z => projectionScale * z - crossSlope * z ** 2;

function project(point, z, depthPerHeight) {
  return {
    x: point.x,
    y: point.y + depthOffset(z),
    slope: point.slope * (1 - (projectionScale - 2 * crossSlope * z) * depthPerHeight),
    z,
    profileY: point.y,
  };
}

function groupStates(inputs, keyFor) {
  const groups = new Map();
  for (const bits of inputs) {
    const key = keyFor(bits);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(bits);
  }
  return groups;
}

const basinRoots = new Map(Object.entries(stableBasins).map(([bits, id]) => [id, bits]));
export const basins = rideMinima.map((minimum, index) => {
  const root = basinRoots.get(minimum.id);
  if (!root || recall(root).length !== 1) throw new Error(`Missing fixed point for ${minimum.id}`);

  const leftPeak = ridePeaks.findLast(peak => peak.x < minimum.x);
  const rightPeak = ridePeaks.find(peak => peak.x > minimum.x);
  return {
    ...minimum,
    root,
    // Clicks on the far left face still select an inward path from the first crest.
    start: index === 0 ? 0 : leftPeak.x,
    left: leftPeak?.x ?? 0,
    right: rightPeak?.x ?? snowlineViewBox.width,
  };
});

const membersByRoot = groupStates(states, bits => recall(bits).at(-1).bits);
if (membersByRoot.size !== basins.length) throw new Error('Each Hopfield fixed point needs a Snowline basin');

export const statePositions = new Map();
for (const basin of basins) {
  statePositions.set(basin.root, project(sampleRide(basin.x), 0, 0));

  // Keep each branch on one side of its attractor so none of its edges crosses a crest.
  const moving = membersByRoot.get(basin.root).filter(bits => bits !== basin.root);
  const branches = Array.from(groupStates(moving, bits => recall(bits).at(-2).bits));
  branches.sort(([first], [second]) => first.localeCompare(second));

  for (const direction of [0, 1]) {
    const edge = direction === 0 ? basin.left : basin.right;
    const elevationSpan = basin.y - sampleRide(edge).y;
    const group = branches.flatMap(([, bits], index) => index % 2 === direction ? bits : []);
    group.sort((a, b) => recall(a)[0].energy - recall(b)[0].energy || a.localeCompare(b));

    group.forEach((bits, i) => {
      const fraction = (i + 1) / (group.length + 1) * 0.94;
      const point = sampleRide(basin.x + (edge - basin.x) * fraction);
      const branch = recall(bits).at(-2).bits;
      const branchNumber = branches.findIndex(([first]) => first === branch);
      const feather = 0.45 + 0.16 * (branchNumber % 4);
      // This cap keeps projected y downhill even as the rider returns to z=0.
      const depthPerHeight = depthLimit * feather / Math.max(elevationSpan, projectionScale);
      statePositions.set(bits, project(point, (basin.y - point.y) * depthPerHeight, depthPerHeight));
    });
  }
}

export const movingStates = Object.freeze(states.filter(bits => recall(bits).length > 1));
export const startingStates = Object.freeze(movingStates
  .filter(bits => statePositions.get(bits).x >= 350 && statePositions.get(bits).x <= 1250)
  .sort((a, b) => statePositions.get(a).y - statePositions.get(b).y)
  .slice(0, 14));

export function positionBetween(from, to, fraction) {
  if (fraction <= 0) return from;
  if (fraction >= 1) return to;

  const point = sampleRide(from.x + (to.x - from.x) * fraction);
  const depthPerHeight = (from.z - to.z) / (to.profileY - from.profileY);
  const z = from.z - (point.y - from.profileY) * depthPerHeight;
  return project(point, z, depthPerHeight);
}

export function stateAtPoint(point) {
  if (!point || !Number.isFinite(point.y)) return null;
  const profile = sampleRide(point.x);
  if (!profile || point.y < profile.y - 1e-8 || point.y > snowlineViewBox.height) return null;

  const basin = basins.find(({ start, right }) => point.x >= start && point.x < right) ?? basins.at(-1);
  const targetY = Math.min(point.y, profile.y + depthOffset(depthLimit));
  let nearest = basin.root;
  let bestDistance = Infinity;

  for (const bits of membersByRoot.get(basin.root)) {
    const position = statePositions.get(bits);
    const vertical = ridingDepth ? position.y - targetY : 0;
    const squaredDistance = (position.x - point.x) ** 2 + vertical ** 2;
    if (squaredDistance < bestDistance) {
      nearest = bits;
      bestDistance = squaredDistance;
    }
  }

  return nearest;
}
