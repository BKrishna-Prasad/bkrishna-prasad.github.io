export const snowlineTiming = {
  minTravel: 1500,
  maxTravel: 5300,
  minStep: 430,
  closedNavigation: 1450,
  openNavigation: 3650,
  notice: 2700,
  wave: 900,
};

// Integrate time along the projected curve. A steeper track carries more speed,
// while the minimum edge weight keeps short changes visible in the experiment.
export function buildJourney(positions, positionBetween) {
  const steps = [{ time: 0, edge: 0, fraction: 0 }];
  const arrivals = [0];
  let total = 0;

  for (let edge = 0; edge < positions.length - 1; edge++) {
    const from = positions[edge];
    const to = positions[edge + 1];
    const samples = 24;
    const cost = [];
    let previous = from;
    let elapsed = 0;

    for (let sample = 1; sample <= samples; sample++) {
      const point = positionBetween(from, to, sample / samples);
      const distance = Math.hypot(point.x - previous.x, point.y - previous.y);
      const speed = .095 + .09 * Math.min(1.8, Math.abs(point.slope));
      elapsed += distance / speed;
      cost.push(elapsed);
      previous = point;
    }

    const weight = Math.max(snowlineTiming.minStep, elapsed);
    for (let sample = 1; sample <= samples; sample++) {
      const fraction = sample / samples;
      // Distribute extra reading time across the entire edge, without pausing at states.
      const time = total + cost[sample - 1] + (weight - elapsed) * fraction;
      steps.push({ time, edge, fraction });
    }
    total += weight;
    arrivals.push(total);
  }

  const duration = Math.max(snowlineTiming.minTravel, Math.min(snowlineTiming.maxTravel, total));
  return { steps, arrivals, duration, total };
}

export function sampleJourney(journey, elapsed, positions, positionBetween) {
  const { steps, arrivals, duration, total } = journey;
  const progress = Math.max(0, Math.min(1, elapsed / duration));
  const time = total * (progress * progress * (3 - 2 * progress));
  let lower = 0;
  let upper = steps.length - 1;

  while (upper - lower > 1) {
    const middle = Math.floor((lower + upper) / 2);
    if (steps[middle].time <= time) lower = middle;
    else upper = middle;
  }

  const previous = steps[lower];
  const next = steps[upper];
  const from = positions[next.edge];
  const to = positions[next.edge + 1];
  const before = previous.edge === next.edge ? previous.fraction : 0;
  const fraction = before + (next.fraction - before) * (time - previous.time) / (next.time - previous.time);
  const point = progress === 1 ? positions.at(-1) : positionBetween(from, to, fraction);
  const step = arrivals.findLastIndex(arrival => arrival <= time);

  return { point, step, direction: Math.sign(to.x - from.x), complete: progress === 1 };
}
