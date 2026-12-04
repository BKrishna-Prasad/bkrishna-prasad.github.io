export const snowlineViewBox = { width: 1600, height: 900 };
export const rideShelf = { from: 774, to: 831 };

// Increasing SVG y means descending. IDs identify minima that can be linked to pages.
const knots = [
  [0, 442], [48, 427], [95, 385], [126, 344], [155, 318],
  [184, 336], [219, 387], [256, 437], [288, 463, 'shallow-west'],
  [325, 448], [348, 471], [383, 536], [418, 581], [454, 594, 'west-bowl'],
  [490, 583], [538, 522], [577, 439], [619, 350], [645, 314], [664, 299],
  [684, 321], [708, 364], [746, 430], [rideShelf.from, 460],
  [805, 467], [rideShelf.to, 472], [854, 498], [889, 574], [919, 637],
  [951, 681], [974, 692, 'glacier-bowl'],
  [1009, 674], [1049, 615], [1090, 528], [1120, 460], [1145, 428],
  [1171, 448], [1201, 489], [1224, 513], [1247, 525, 'shallow-east'],
  [1282, 509], [1307, 533], [1340, 581], [1363, 601], [1394, 610, 'east-bowl'],
  [1434, 592], [1477, 534], [1512, 470], [1538, 437], [1560, 426], [snowlineViewBox.width, 414],
];

const intervals = knots.slice(1).map(([x, y], index) => {
  const [previousX, previousY] = knots[index];
  const width = x - previousX;
  return { width, slope: (y - previousY) / width };
});

// Weighted harmonic tangents preserve monotonicity on each interval.
// At a turning point the zero tangent joins the two slopes without overshoot.
const tangents = knots.map((_, index) => {
  const left = intervals[index - 1];
  const right = intervals[index];
  if (!left) return right.slope;
  if (!right) return left.slope;
  if (left.slope * right.slope <= 0) return 0;

  const leftWeight = 2 * right.width + left.width;
  const rightWeight = right.width + 2 * left.width;
  return (leftWeight + rightWeight) / (leftWeight / left.slope + rightWeight / right.slope);
});

const segments = intervals.map(({ width }, index) => {
  const [x0, y0] = knots[index];
  const [x1, y1] = knots[index + 1];
  const third = width / 3;
  return {
    x0, y0, x1, y1, width,
    controlY0: y0 + third * tangents[index],
    controlY1: y1 - third * tangents[index + 1],
  };
});

const [firstX, firstY] = knots[0];
const [lastX] = knots.at(-1);
const pathSegments = segments.map(({ x0, x1, y1, width, controlY0, controlY1 }) =>
  `C${x0 + width / 3} ${controlY0} ${x1 - width / 3} ${controlY1} ${x1} ${y1}`,
);

export const rideLine = `M${firstX} ${firstY} ${pathSegments.join(' ')}`;
export const terrainShape = `${rideLine} L${lastX} ${snowlineViewBox.height} H${firstX} Z`;

export const rideMinima = knots.flatMap(([x, y, id], index) => {
  const left = intervals[index - 1];
  const right = intervals[index];
  return left?.slope > 0 && right?.slope < 0 ? [{ id: id ?? `basin-${x}`, x, y }] : [];
});

export const ridePeaks = knots.flatMap(([x, y], index) => {
  const left = intervals[index - 1];
  const right = intervals[index];
  return left?.slope < 0 && right?.slope > 0 ? [{ x, y }] : [];
});

export function sampleRide(x) {
  if (!Number.isFinite(x) || x < firstX || x > lastX) return null;

  let start = 0;
  let end = segments.length - 1;
  while (start < end) {
    const middle = Math.floor((start + end) / 2);
    if (x <= segments[middle].x1) end = middle;
    else start = middle + 1;
  }

  const { x0, y0, y1, width, controlY0, controlY1 } = segments[start];
  // Equidistant Bézier x controls make x linear in t, so no root solve is needed.
  const t = (x - x0) / width;
  const u = 1 - t;
  const y = u ** 3 * y0 + 3 * u ** 2 * t * controlY0 + 3 * u * t ** 2 * controlY1 + t ** 3 * y1;
  const slope = 3 * (
    u ** 2 * (controlY0 - y0) + 2 * u * t * (controlY1 - controlY0) + t ** 2 * (y1 - controlY1)
  ) / width;
  return { x, y, slope };
}

export function readTerrainPoint(terrainPath, clientX, clientY) {
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
  const inverse = terrainPath.getScreenCTM()?.inverse();
  if (!inverse) return null;

  // SVG screen transforms can expose the affine coefficients without DOMMatrix methods.
  const { a, b, c, d, e, f } = inverse;
  const point = { x: a * clientX + c * clientY + e, y: b * clientX + d * clientY + f };
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !terrainPath.isPointInFill(point)) return null;
  return point;
}

export function projectRidePoint(terrainPath, clientX, clientY) {
  const point = readTerrainPoint(terrainPath, clientX, clientY);
  return point ? sampleRide(point.x) : null;
}
