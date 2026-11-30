import type { APIRoute } from 'astro';
import { Color } from 'three';
import {
  ballRadius, defaultTerrainView, neutralPoint, terrainBaseHeight, terrainExtent, terrainHeight, terrainNormal,
} from '../landscape/terrain';
import theme from '../styles/theme.css?raw';

type Point = readonly [x: number, y: number, z: number];

const radians = Math.PI / 180;
const yaw = defaultTerrainView.yaw * radians;
const elevation = defaultTerrainView.elevation * radians;
const scale = 202;
const columns = 32;
const rows = 28;

const depth = ([x, , z]: Point) => x * Math.sin(yaw) + z * Math.cos(yaw);
const project = (point: Point) => [
  380 + scale * (point[0] * Math.cos(yaw) - point[2] * Math.sin(yaw)),
  208 + scale * (depth(point) * Math.sin(elevation) - point[1] * Math.cos(elevation)),
] as const;
const surface = (x: number, z: number): Point => [x, terrainHeight(x, z), z];
const points = (vertices: Point[]) => vertices.map(point => project(point).map(value => value.toFixed(1)).join(',')).join(' ');

function color(name: string) {
  const hex = theme.match(new RegExp(`--landscape-${name}:\\s*(#[0-9a-f]{6})\\s*;`, 'i'))?.[1];
  if (!hex) throw new Error(`Missing landscape color: ${name}`);
  return hex;
}

export const GET: APIRoute = () => {
  const furrow = new Color(color('furrow'));
  const stone = new Color(color('clay'));
  const crest = new Color(color('crest'));
  const cut = color('cut');
  const hatch = color('hatch');
  const marker = color('ball');
  const shadow = color('shadow');
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  const facets: { depth: number; shape: string }[] = [];

  // Sample the same heightfield as the interactive mesh. Paint distant cells first.
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = terrainExtent.x * (2 * column / columns - 1);
      const z = terrainExtent.z * (2 * row / rows - 1);
      const dx = 2 * terrainExtent.x / columns;
      const dz = 2 * terrainExtent.z / rows;
      const center = surface(x + dx / 2, z + dz / 2);
      const [nx, ny, nz] = terrainNormal(center[0], center[2]);
      const level = center[1];
      const tint = level < 0.04
        ? furrow.clone().lerp(stone, clamp((level + .38) / .42))
        : stone.clone().lerp(crest, clamp((level - .04) / .55));
      const light = clamp((-.52 * nx + .73 * ny + .44 * nz + .2) / 1.2);
      const fill = `#${tint.multiplyScalar(.60 + .52 * light).getHexString()}`;
      const corners = [surface(x, z), surface(x + dx, z), surface(x + dx, z + dz), surface(x, z + dz)];
      facets.push({ depth: depth(center), shape: `<polygon fill="${fill}" stroke="${fill}" stroke-width=".35" points="${points(corners)}"/>` });
    }
  }

  const front = Array.from({ length: columns + 1 }, (_, i) => surface(terrainExtent.x * (2 * i / columns - 1), terrainExtent.z));
  const side = Array.from({ length: rows + 1 }, (_, i) => surface(terrainExtent.x, terrainExtent.z * (1 - 2 * i / rows)));
  const walls = [front, side].map((rim, index) => {
    const underside = rim.toReversed().map(([x, , z]): Point => [x, terrainBaseHeight, z]);
    const face = points([...rim, ...underside]);
    const fill = index ? `#${new Color(cut).multiplyScalar(.81).getHexString()}` : cut;
    return `<polygon fill="${fill}" points="${face}"/><polygon fill="url(#hatch)" points="${face}"/>`;
  }).join('');

  const [x, z] = neutralPoint;
  const [bx, by] = project([x, terrainHeight(x, z) + ballRadius, z]);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 480">
  <defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><path d="M0 0v6" stroke="${hatch}" opacity=".37"/></pattern><radialGradient id="shadow"><stop stop-color="${shadow}" stop-opacity=".22"/><stop offset="1" stop-color="${shadow}" stop-opacity="0"/></radialGradient></defs>
  <ellipse cx="387" cy="343" rx="318" ry="120" fill="url(#shadow)"/>
  ${walls}${facets.sort((a, b) => a.depth - b.depth).map(facet => facet.shape).join('')}
  <circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${ballRadius * scale}" fill="${marker}"/>
</svg>`;
  return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' } });
};
