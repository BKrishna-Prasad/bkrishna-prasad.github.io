export type BasinId = 'about' | 'work' | 'personal';
export type GroundPoint = readonly [x: number, z: number];

type Relief = readonly [x: number, z: number, amplitude: number, spreadX: number, spreadZ: number];

export const terrainExtent = { x: 1.2, z: 1 };
export const terrainBaseHeight = -0.47;
export const defaultTerrainView = { yaw: 21, elevation: 40, distanceFactor: 0.93 };
export const neutralPoint: GroundPoint = [0.11, 0.34];
export const ballRadius = 0.041;

export const basins = {
  about: { floor: [-0.560, 0.325], start: [-0.862, 0.456], well: [-0.57, 0.31, 0.44, 0.38, 0.39] },
  work: { floor: [0.033, -0.354], start: [0.271, -0.583], well: [0.03, -0.36, 0.51, 0.34, 0.43] },
  personal: { floor: [0.579, 0.411], start: [0.730, 0.118], well: [0.58, 0.38, 0.45, 0.43, 0.42] },
} as const satisfies Record<BasinId, { floor: GroundPoint; start: GroundPoint; well: Relief }>;

export const basinIds = Object.keys(basins) as BasinId[];

const ridges: Relief[] = [
  [-0.74, -0.51, 0.81, 0.26, 0.20],
  [0.48, -0.68, 0.82, 0.32, 0.20],
  [-0.25, -0.76, 0.52, 0.22, 0.19],
  [0.83, -0.22, 0.33, 0.25, 0.34],
  [-0.90, 0.57, 0.21, 0.19, 0.43],
  [-0.05, 0.24, 0.22, 0.23, 0.38],
  [0.41, 0.90, 0.16, 0.59, 0.14],
];

function gaussian(x: number, z: number, [cx, cz, amplitude, spreadX, spreadZ]: Relief) {
  return amplitude * Math.exp(-(((x - cx) / spreadX) ** 2 + ((z - cz) / spreadZ) ** 2));
}

export function terrainHeight(x: number, z: number) {
  const ridgeHeight = ridges.reduce((sum, ridge) => sum + gaussian(x, z, ridge), 0);
  const wellDepth = basinIds.reduce((sum, id) => sum + gaussian(x, z, basins[id].well), 0);
  const shoulders = gaussian(x, z, [0, 0, 0.09, 1.6, 1]);
  const erosion = Math.cos(17 * x + 2 * z) * Math.sin(15 * z - 4 * x)
    * gaussian(x, z, [-0.1, -0.60, 0.032, 1.22, 0.35]);
  const rim = 0.24 * ((x / terrainExtent.x) ** 12 + (z / terrainExtent.z) ** 12);
  return 0.04 - 0.07 * z + shoulders + ridgeHeight - wellDepth + erosion + rim;
}

export function terrainNormal(x: number, z: number): readonly [number, number, number] {
  const spacing = 0.001;
  const dx = (terrainHeight(x + spacing, z) - terrainHeight(x - spacing, z)) / (2 * spacing);
  const dz = (terrainHeight(x, z + spacing) - terrainHeight(x, z - spacing)) / (2 * spacing);
  const length = Math.hypot(dx, 1, dz);
  return [-dx / length, 1 / length, -dz / length];
}

/** Follow the local slope with backtracking to keep every step downhill. */
export function traceDescent(start: GroundPoint) {
  const path = [start];
  let [x, z] = start;
  let height = terrainHeight(x, z);
  for (let attempt = 0; attempt < 300; attempt++) {
    const [nx, , nz] = terrainNormal(x, z);
    if (Math.hypot(nx, nz) < 0.004) break;
    let stride = 0.034;
    let downhill = false;
    for (let trial = 0; trial < 8; trial++) {
      const nextX = Math.max(-terrainExtent.x + .025, Math.min(terrainExtent.x - .025, x + nx * stride));
      const nextZ = Math.max(-terrainExtent.z + .025, Math.min(terrainExtent.z - .025, z + nz * stride));
      const nextHeight = terrainHeight(nextX, nextZ);
      if (nextHeight < height - 1e-7) {
        x = nextX;
        z = nextZ;
        height = nextHeight;
        path.push([x, z]);
        downhill = true;
        break;
      }
      stride /= 2;
    }
    if (!downhill) break;
  }
  const basin = basinIds.find((id) => {
    const [cx, cz] = basins[id].floor;
    return Math.hypot(x - cx, z - cz) < 0.16;
  });
  return { path, basin };
}
