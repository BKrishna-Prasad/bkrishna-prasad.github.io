const gesture = [
  [0, 0],
  [.26, -66],
  [.42, -57],
  [.58, -68],
  [.72, -58],
  [1, 0],
];

export function waveAngle(progress) {
  if (progress <= 0 || progress >= 1) return 0;

  const endIndex = gesture.findIndex(([time]) => time >= progress);
  const [startTime, startAngle] = gesture[endIndex - 1];
  const [endTime, endAngle] = gesture[endIndex];
  const fraction = (progress - startTime) / (endTime - startTime);
  const eased = fraction * fraction * (3 - 2 * fraction);
  return startAngle + (endAngle - startAngle) * eased;
}

export const scarfMotion = {
  idleAmplitude: 2.45,
  travelAmplitude: 6.55,
  briskSpeed: .14,
  responseMs: 110,
  phasePerMs: .008,
};

// Each fold lags behind the one nearer the neck. Both edges share the same bends.
export function scarfTailPath(phase, amplitude) {
  const collar = -1.6 + .26 * amplitude * Math.sin(phase);
  const fold = -2.5 + .68 * amplitude * Math.sin(phase - 1.25);
  const tip = -2.2 + amplitude * Math.sin(phase - 2.5);
  return `M0 0 C-4 0 -7 ${collar} -10 ${collar} S-16 ${fold} -20 ${fold} S-27 ${tip} -32 ${tip} L-32 ${tip + 4} C-27 ${tip + 4} -24 ${fold + 4} -20 ${fold + 4} S-14 ${collar + 4} -10 ${collar + 4} S-4 4 0 4 Z`;
}
