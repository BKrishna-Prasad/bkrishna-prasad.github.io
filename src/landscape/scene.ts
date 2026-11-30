import {
  BufferGeometry, Color, DataTexture, DirectionalLight, Float32BufferAttribute, HemisphereLight,
  Line, LineBasicMaterial, LineSegments, LinearFilter, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Quaternion, Raycaster, Scene, SphereGeometry,
  Vector2, Vector3, WebGLRenderer,
} from 'three';
import {
  ballRadius, basinIds, basins, defaultTerrainView, neutralPoint, terrainBaseHeight, terrainExtent, terrainHeight, terrainNormal,
  type BasinId, type GroundPoint,
} from './terrain';

export interface LandscapeScene {
  resize(width: number, height: number): void;
  setPath(points: readonly GroundPoint[]): void;
  setBall(progress: number): void;
  setHighlightedBasin(basinId: BasinId | null): void;
  pickPoint(clientX: number, clientY: number): GroundPoint | null;
  rotateView(direction: -1 | 1): void;
  resetView(): void;
  dispose(): void;
}

const columns = 88;
const rows = 74;
const contourLevels = [-0.27, -0.17, -0.07, 0.03, 0.13, 0.23, 0.33, 0.43, 0.53, 0.63];
const yawLimits = [-7, 50] as const;
const elevationLimits = [37, 49] as const;
const trailSamples = 22;
const radians = Math.PI / 180;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function makeSurfaceColors(canvas: HTMLCanvasElement) {
  const style = getComputedStyle(canvas);
  const color = (name: string, fallback: string) => new Color(style.getPropertyValue(name).trim() || fallback);
  return {
    furrow: color('--landscape-furrow', '#988f7b'),
    clay: color('--landscape-clay', '#c9bda4'),
    crest: color('--landscape-crest', '#e9dcca'),
    cut: color('--landscape-cut', '#9c876c'),
    ball: color('--landscape-ball', '#4b6774'),
    shadow: color('--landscape-shadow', '#71624d'),
    contour: color('--landscape-contour', '#5c5548'),
    hatch: color('--landscape-hatch', '#6d5747'),
    basin: {
      about: color('--basin-about', '#a35942'),
      work: color('--basin-work', '#3b6b72'),
      personal: color('--basin-personal', '#69643c'),
    },
  };
}

function coloredSurface(points: Vector3[], colors: number[], indices: number[]) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points.flatMap(({ x, y, z }) => [x, y, z]), 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function lines(positions: number[], color: Color, opacity: number) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  return new LineSegments(geometry, new LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
}

function terrainContours(points: Vector3[], indices: number[]) {
  const segments: number[] = [];
  for (let index = 0; index < indices.length; index += 3) {
    const triangle = [points[indices[index]], points[indices[index + 1]], points[indices[index + 2]]];
    for (const level of contourLevels) {
      const intersections: number[] = [];
      for (let corner = 0; corner < 3; corner++) {
        const start = triangle[corner];
        const end = triangle[(corner + 1) % 3];
        if ((start.y < level) === (end.y < level)) continue;
        const portion = (level - start.y) / (end.y - start.y);
        // Intersections follow the rendered triangles, so contours never float across a valley.
        intersections.push(start.x + (end.x - start.x) * portion, level + 0.0025, start.z + (end.z - start.z) * portion);
      }
      if (intersections.length === 6) segments.push(...intersections);
    }
  }
  return segments;
}

function makeRelief(colors: ReturnType<typeof makeSurfaceColors>) {
  const vertices: Vector3[] = [];
  const terrainTints: number[] = [];
  const terrainIndices: number[] = [];
  const tint = new Color();

  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const u = 2 * column / columns - 1;
      const v = 2 * row / rows - 1;
      // Trim the very corners while keeping the sides recognizable as a cutaway.
      const cornerTrim = 1 - 0.034 * (u * v) ** 8;
      const x = terrainExtent.x * u * cornerTrim;
      const z = terrainExtent.z * v * cornerTrim;
      const y = terrainHeight(x, z);
      vertices.push(new Vector3(x, y, z));

      if (y < 0.04) tint.copy(colors.furrow).lerp(colors.clay, clamp((y + 0.38) / 0.42, 0, 1));
      else tint.copy(colors.clay).lerp(colors.crest, clamp((y - 0.04) / 0.55, 0, 1));
      tint.multiplyScalar(1 + 0.032 * Math.sin(57 * x + 31 * z) * Math.sin(47 * z - 23 * x));
      for (const id of basinIds) {
        const [cx, cz] = basins[id].floor;
        const spread = ((x - cx) ** 2 + (z - cz) ** 2) / 0.048;
        tint.lerp(colors.basin[id], 0.18 * Math.exp(-spread));
      }
      terrainTints.push(tint.r, tint.g, tint.b);

      if (row === rows || column === columns) continue;
      const corner = row * (columns + 1) + column;
      const nextRow = corner + columns + 1;
      terrainIndices.push(corner, nextRow, corner + 1, corner + 1, nextRow, nextRow + 1);
    }
  }

  const boundary: Vector3[][] = [
    Array.from({ length: columns + 1 }, (_, i) => vertices[i]),
    Array.from({ length: rows + 1 }, (_, i) => vertices[i * (columns + 1) + columns]),
    Array.from({ length: columns + 1 }, (_, i) => vertices[rows * (columns + 1) + columns - i]),
    Array.from({ length: rows + 1 }, (_, i) => vertices[(rows - i) * (columns + 1)]),
  ];
  const faces: Vector3[] = [];
  const faceTints: number[] = [];
  const faceIndices: number[] = [];
  const hatching: number[] = [];
  const exposedLayers = [0, 0.17, 0.25, 0.43, 0.50, 0.64, 0.71, 0.89, 1];
  for (const [face, rim] of boundary.entries()) {
    const offset = faces.length;
    for (const [layer, depth] of exposedLayers.entries()) {
      for (const [index, { x, y, z }] of rim.entries()) {
        const ripple = 0.024 * Math.sin(8 * x + 9 * z) * Math.sin(depth * Math.PI);
        const height = y + (terrainBaseHeight - y) * depth + ripple;
        faces.push(new Vector3(x, height, z));
        tint.copy(colors.clay).lerp(colors.cut, 0.25 + depth * 0.46);
        tint.multiplyScalar(1 + (layer % 2 ? -0.036 : 0.037) + 0.014 * Math.sin(index * 0.81));
        faceTints.push(tint.r, tint.g, tint.b);
        if (layer === exposedLayers.length - 1 || index === rim.length - 1) continue;
        const a = offset + layer * rim.length + index;
        const c = a + rim.length;
        faceIndices.push(a, a + 1, c, a + 1, c + 1, c);
      }
    }

    const outward = [[0, -1], [1, 0], [0, 1], [-1, 0]][face];
    const margin = 8;
    for (let start = margin; start < rim.length - margin; start += 2) {
      const first = rim[start];
      const last = rim[start + 4];
      hatching.push(
        first.x + 0.002 * outward[0], first.y - 0.025, first.z + 0.002 * outward[1],
        last.x + 0.002 * outward[0], terrainBaseHeight + 0.016, last.z + 0.002 * outward[1],
      );
    }
  }

  const material = new MeshLambertMaterial({ vertexColors: true });
  return {
    terrain: new Mesh(coloredSurface(vertices, terrainTints, terrainIndices), material),
    cut: new Mesh(coloredSurface(faces, faceTints, faceIndices), material),
    contours: lines(terrainContours(vertices, terrainIndices), colors.contour, 0.41),
    hatch: lines(hatching, colors.hatch, 0.24),
    framingPoints: [...vertices.filter((_, i) => i % 17 === 0), ...faces.filter((_, i) => i % 13 === 0)],
  };
}

function makeBasinHighlight(id: BasinId, color: Color) {
  const [cx, cz] = basins[id].floor;
  const segments: number[] = [];
  for (let i = 0; i < 48; i++) {
    for (const t of [i, i + 1]) {
      const angle = 2 * Math.PI * t / 48;
      const x = cx + 0.11 * Math.cos(angle);
      const z = cz + 0.11 * Math.sin(angle);
      segments.push(x, terrainHeight(x, z) + 0.006, z);
    }
  }
  return lines(segments, color, 0.80);
}

function makeSoftShadowTexture() {
  const size = 48;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const start = 4 * (y * size + x);
      const squareRadius = ((2 * x + 1) / size - 1) ** 2 + ((2 * y + 1) / size - 1) ** 2;
      pixels.fill(255, start, start + 3);
      pixels[start + 3] = Math.round(255 * Math.max(0, 1 - squareRadius) ** 3);
    }
  }

  const texture = new DataTexture(pixels, size, size);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function preparePath(points: readonly GroundPoint[]) {
  const rotations = [new Quaternion()];
  const distances = [0];
  const [startX, startZ] = points[0];
  let previous = new Vector3(startX, terrainHeight(startX, startZ), startZ);
  for (const [x, z] of points.slice(1)) {
    const next = new Vector3(x, terrainHeight(x, z), z);
    const delta = new Vector3().subVectors(next, previous);
    const distance = delta.length();
    const axis = new Vector3(...terrainNormal(x, z)).cross(delta).normalize();
    const turn = new Quaternion().setFromAxisAngle(axis, distance / ballRadius);
    rotations.push(rotations.at(-1)!.clone().premultiply(turn));
    distances.push(distances.at(-1)! + distance);
    previous = next;
  }
  return { points, rotations, distances };
}

function samplePath(path: ReturnType<typeof preparePath>, progress: number) {
  const { points, distances, rotations } = path;
  if (points.length === 1) return { point: points[0], turn: rotations[0] };
  const distance = distances.at(-1)! * clamp(progress, 0, 1);
  const next = Math.max(1, distances.findIndex((step) => step >= distance));
  const fraction = (distance - distances[next - 1]) / (distances[next] - distances[next - 1]);
  const [x, z] = points[next - 1];
  const [endX, endZ] = points[next];
  return {
    point: [x + (endX - x) * fraction, z + (endZ - z) * fraction] as GroundPoint,
    turn: new Quaternion().slerpQuaternions(rotations[next - 1], rotations[next], fraction),
  };
}

export function createLandscapeScene(canvas: HTMLCanvasElement, onViewChange?: () => void): LandscapeScene {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
  if (!context) throw new Error('WebGL 2 is unavailable.');
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setClearColor(0xffffff, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.1, 32);
  const target = new Vector3(0, 0.055, 0);
  const colors = makeSurfaceColors(canvas);
  const { terrain, cut, contours, hatch, framingPoints } = makeRelief(colors);
  const ball = new Mesh(new SphereGeometry(ballRadius, 26, 20), new MeshStandardMaterial({
    color: colors.ball, roughness: 0.59, metalness: 0,
  }));
  const light = new DirectionalLight('#fff3df', 2.56);
  light.position.set(-4.2, 4.2, 2.4);
  scene.add(terrain, cut, contours, hatch, ball, light, new HemisphereLight('#f3f5ff', '#91755e', 1.04));

  const shadowTexture = makeSoftShadowTexture();
  const castShadow = new Mesh(new PlaneGeometry(4.1, 3.2), new MeshBasicMaterial({
    color: colors.shadow, map: shadowTexture, transparent: true, opacity: 0.24, depthWrite: false,
  }));
  castShadow.rotation.x = -Math.PI / 2;
  castShadow.position.set(0.26, terrainBaseHeight - 0.012, -0.125);
  const contact = new Mesh(new PlaneGeometry(0.19, 0.15), new MeshBasicMaterial({
    color: colors.shadow, map: shadowTexture, transparent: true, opacity: 0.72, depthWrite: false,
  }));
  scene.add(castShadow, contact);

  const highlight = { about: makeBasinHighlight('about', colors.basin.about), work: makeBasinHighlight('work', colors.basin.work), personal: makeBasinHighlight('personal', colors.basin.personal) };
  scene.add(...Object.values(highlight));
  let path = preparePath([neutralPoint]);
  const trailGeometry = new BufferGeometry();
  const trailPosition = new Float32BufferAttribute(new Float32Array(trailSamples * 3), 3);
  const trailColor = new Float32BufferAttribute(new Float32Array(trailSamples * 4), 4);
  trailGeometry.setAttribute('position', trailPosition);
  trailGeometry.setAttribute('color', trailColor);
  const trail = new Line(trailGeometry, new LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  trail.visible = false;
  trail.frustumCulled = false;
  scene.add(trail);

  const project = new Vector3();
  const normal = new Vector3();
  const planeNormal = new Vector3(0, 0, 1);
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  let orbitPointer: { id: number; x: number; y: number; startX: number; startY: number; moving: boolean } | undefined;
  const events = new AbortController();
  let ready = false;
  let highlighted: BasinId | null = null;
  let fitDistance = 5;
  let view = { ...defaultTerrainView };
  let frame = 0;

  function render() {
    if (ready) renderer.render(scene, camera);
  }

  function placeCamera(distance: number, yaw = view.yaw, elevation = view.elevation) {
    const horizontalRadius = distance * Math.cos(elevation * radians);
    camera.position.set(
      target.x + horizontalRadius * Math.sin(yaw * radians),
      target.y + distance * Math.sin(elevation * radians),
      target.z + horizontalRadius * Math.cos(yaw * radians),
    );
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }

  function updateView() {
    // Use the reserved margin near the default framing and pull back toward the orbit limits.
    const yawEdge = Math.abs(view.yaw - defaultTerrainView.yaw) / 27;
    const pitchEdge = Math.abs(view.elevation - defaultTerrainView.elevation) / 6;
    const margin = Math.min(1, Math.max(yawEdge, pitchEdge));
    placeCamera(fitDistance * (view.distanceFactor + (1 - view.distanceFactor) * margin));
    render();
    onViewChange?.();
  }

  function queueView() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      updateView();
    });
  }

  function resize(width: number, height: number) {
    if (width < 1 || height < 1) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(1_150_000 / (width * height))));
    renderer.setSize(Math.floor(width), Math.floor(height), false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    let near = 2;
    let far = 13;
    const checkAngles = [defaultTerrainView.yaw, ...yawLimits];
    const checkElevations = [defaultTerrainView.elevation, ...elevationLimits];
    for (let step = 0; step < 14; step++) {
      const distance = (near + far) / 2;
      const fits = checkAngles.every((yaw) => checkElevations.every((elevation) => {
        placeCamera(distance, yaw, elevation);
        return framingPoints.every((point) => {
          project.copy(point).project(camera);
          return Math.abs(project.x) < 0.97 && Math.abs(project.y) < 0.92;
        });
      }));
      if (fits) far = distance;
      else near = distance;
    }
    fitDistance = far;
    ready = true;
    updateView();
  }

  function drawTrail(progress: number) {
    trail.visible = path.points.length > 1 && progress > 0.025;
    if (!trail.visible) return;

    const from = Math.max(0, progress - 0.34);
    for (let i = 0; i < trailSamples; i++) {
      const age = i / (trailSamples - 1);
      const { point: [x, z] } = samplePath(path, from + (progress - from) * age);
      trailPosition.setXYZ(i, x, terrainHeight(x, z) + 0.006, z);
      trailColor.setXYZW(i, colors.ball.r, colors.ball.g, colors.ball.b, age * 0.76);
    }
    trailPosition.needsUpdate = true;
    trailColor.needsUpdate = true;
  }

  function setPath(points: readonly GroundPoint[]) {
    path = preparePath(points);
  }

  function setBall(progress: number) {
    const { point: [x, z], turn } = samplePath(path, progress);
    ball.quaternion.copy(turn);
    drawTrail(progress);
    const y = terrainHeight(x, z);
    normal.set(...terrainNormal(x, z));
    ball.position.set(x, y, z).addScaledVector(normal, ballRadius + 0.002);
    contact.position.set(x, y, z).addScaledVector(normal, 0.005);
    contact.quaternion.setFromUnitVectors(planeNormal, normal);
    render();
  }

  function setHighlightedBasin(id: BasinId | null) {
    if (highlighted === id) return;
    if (highlighted) highlight[highlighted].material.opacity = 0.80;
    if (id) highlight[id].material.opacity = 1;
    highlighted = id;
    render();
  }

  function pickPoint(clientX: number, clientY: number): GroundPoint | null {
    if (!ready) return null;
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width < 1 || bounds.height < 1) return null;
    pointer.set(2 * (clientX - bounds.left) / bounds.width - 1, 1 - 2 * (clientY - bounds.top) / bounds.height);
    if (Math.abs(pointer.x) > 1 || Math.abs(pointer.y) > 1) return null;
    raycaster.setFromCamera(pointer, camera);
    const point = raycaster.intersectObject(terrain)[0]?.point;
    return point ? [point.x, point.z] : null;
  }

  function rotateView(turn: -1 | 1) {
    view.yaw = clamp(view.yaw + turn * 13, ...yawLimits);
    updateView();
  }

  function resetView() {
    view = { ...defaultTerrainView };
    updateView();
  }

  function beginOrbit(event: PointerEvent) {
    if (event.button !== 0 || !event.isPrimary) return;
    orbitPointer = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, moving: false };
    canvas.setPointerCapture(event.pointerId);
  }

  function moveOrbit(event: PointerEvent) {
    if (orbitPointer?.id !== event.pointerId) return;
    const { clientX: x, clientY: y } = event;
    if (!orbitPointer.moving && Math.hypot(x - orbitPointer.startX, y - orbitPointer.startY) <= 7) return;
    orbitPointer.moving = true;
    view.yaw = clamp(view.yaw - (x - orbitPointer.x) * 0.13, ...yawLimits);
    view.elevation = clamp(view.elevation + (y - orbitPointer.y) * 0.105, ...elevationLimits);
    orbitPointer.x = x;
    orbitPointer.y = y;
    queueView();
  }

  canvas.addEventListener('pointerdown', beginOrbit, { signal: events.signal });
  canvas.addEventListener('pointermove', moveOrbit, { signal: events.signal });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    canvas.addEventListener(type, (event) => {
      if (orbitPointer?.id === event.pointerId) orbitPointer = undefined;
    }, { signal: events.signal });
  }

  function dispose() {
    events.abort();
    cancelAnimationFrame(frame);
    for (const object of [terrain, cut, contours, hatch, ball, castShadow, contact, trail, ...Object.values(highlight)]) {
      object.geometry.dispose();
      if (object !== cut) object.material.dispose();
    }
    shadowTexture.dispose();
    renderer.dispose();
  }

  setBall(0);
  return { resize, setPath, setBall, setHighlightedBasin, pickPoint, rotateView, resetView, dispose };
}
