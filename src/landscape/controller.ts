import { memoryExample } from '../hopfield/model.mjs';
import { createRecallPlayback } from '../hopfield/playback.mjs';
import { bindNetworkPanel } from '../hopfield/panel';
import type { LandscapeScene } from './scene';
import { basins, neutralPoint, traceDescent, type BasinId, type GroundPoint } from './terrain';

export function mountLandscape(element: HTMLElement) {
  const canvas = element.querySelector<HTMLCanvasElement>('canvas');
  const viewport = element.querySelector<HTMLElement>('[data-landscape-viewport]');
  const controls = element.querySelector<HTMLElement>('[data-camera-controls]');
  const help = element.querySelector<HTMLElement>('[data-landscape-help]');
  const result = element.querySelector<HTMLElement>('[data-terrain-result]');
  const status = element.querySelector<HTMLElement>('[data-terrain-status]');
  const visit = element.querySelector<HTMLAnchorElement>('[data-terrain-visit]');
  const experiment = element.querySelector<HTMLElement>('[data-memory-experiment]');
  const memoryStatus = element.querySelector<HTMLElement>('[data-memory-message]');
  const recallButton = element.querySelector<HTMLButtonElement>('[data-try-recall]');
  if (!canvas || !viewport || !controls || !help || !result || !status || !visit || !experiment || !memoryStatus || !recallButton) return;

  const anchors = new Map([...element.querySelectorAll<HTMLAnchorElement>('[data-basin]')]
    .map(anchor => [anchor.dataset.basin as BasinId, anchor]));
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let scene: LandscapeScene | undefined;
  let paintPanel: ReturnType<typeof bindNetworkPanel> | undefined;
  let rollFrame = 0;
  let pointer: { id: number; x: number; y: number } | undefined;
  let dragged = false;
  let wasRolling = false;
  let activeBasin: BasinId | undefined;
  let sceneAvailable = true;

  const playback = createRecallPlayback({
    defaultInput: memoryExample,
    expandedInterval: 65,
    onChange(state) {
      paintPanel?.(state);
      recallButton.disabled = state.phase === 'recalling';
      const match = state.result?.match;
      let message = 'Can a network recover a memory after one bit is flipped?';
      if (state.phase === 'recalling') message = 'The network is updating one bit at a time…';
      if (state.phase === 'paused') message = 'Recall paused. Continue under States and energy.';
      if (state.phase === 'settled') {
        const label = match && anchors.get(match.id as BasinId)?.textContent?.trim();
        message = label ? `Recalled the stored pattern for ${label}.`
          : state.result?.converged ? 'The network settled into an unfamiliar pattern. Try the example again.'
          : 'The network reached its update limit. Try the example again.';
      }
      if (memoryStatus.textContent !== message) memoryStatus.textContent = message;
    },
  });
  paintPanel = bindNetworkPanel(element, playback);
  playback.setReducedMotion(motion.matches);
  experiment.hidden = false;
  recallButton.addEventListener('click', () => {
    playback.reset();
    playback.play();
  });

  function highlight(id?: BasinId) {
    for (const [basinId, anchor] of anchors) anchor.toggleAttribute('data-highlighted', id === basinId);
    scene?.setHighlightedBasin(id ?? null);
  }

  function stopRoll() {
    cancelAnimationFrame(rollFrame);
    rollFrame = 0;
    wasRolling = false;
  }

  function reset() {
    stopRoll();
    activeBasin = undefined;
    result.hidden = true;
    highlight();
    scene?.setPath([neutralPoint]);
    scene?.setBall(0);
    scene?.resetView();
  }

  function drop(start: GroundPoint, selected?: BasinId) {
    if (!scene) return;
    stopRoll();
    const { path, basin } = traceDescent(start);
    scene.setPath(path);
    scene.setBall(0);
    activeBasin = basin;
    highlight(basin);
    result.hidden = false;
    visit.hidden = true;
    status.textContent = 'Rolling downhill…';

    function settle() {
      stopRoll();
      scene?.setBall(1);
      const destination = basin && anchors.get(basin);
      const label = destination?.textContent?.trim();
      if (destination && label) {
        status.textContent = `Settled in ${label}.`;
        visit.href = destination.href;
        visit.textContent = `Visit ${label}`;
        visit.hidden = false;
        if (selected === basin) window.location.assign(destination.href);
      } else {
        status.textContent = 'The ball settled between the named basins. Try another slope.';
      }
    }

    if (motion.matches || path.length < 2) {
      settle();
      return;
    }
    wasRolling = true;
    const started = performance.now();
    const duration = Math.min(1650, Math.max(550, path.length * 34));
    const animate = (now: number) => {
      const t = Math.min(1, (now - started) / duration);
      if (t >= 1) settle();
      else {
        scene?.setBall(t * t * (3 - 2 * t));
        rollFrame = requestAnimationFrame(animate);
      }
    };
    rollFrame = requestAnimationFrame(animate);
  }

  const plainClick = (event: MouseEvent) =>
    event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

  for (const [id, anchor] of anchors) {
    anchor.addEventListener('click', (event) => {
      if (!scene || motion.matches || !plainClick(event)) return;
      event.preventDefault();
      drop(basins[id].start, id);
    });
    anchor.addEventListener('pointerenter', () => highlight(id));
    anchor.addEventListener('pointerleave', () => highlight(activeBasin));
    anchor.addEventListener('focus', () => highlight(id));
    anchor.addEventListener('blur', () => highlight(activeBasin));
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary) {
      dragged = true;
      return;
    }
    if (event.button !== 0) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    dragged = false;
  });
  canvas.addEventListener('pointermove', (event) => {
    if (pointer && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 7) dragged = true;
  });
  canvas.addEventListener('pointerup', (event) => {
    if (pointer?.id !== event.pointerId) return;
    dragged ||= Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 7;
    pointer = undefined;
  });
  canvas.addEventListener('pointercancel', () => { pointer = undefined; dragged = true; });
  canvas.addEventListener('click', (event) => {
    if (dragged || !plainClick(event)) return;
    const point = scene?.pickPoint(event.clientX, event.clientY);
    if (point) drop(point);
  });
  controls.querySelectorAll<HTMLButtonElement>('[data-rotate]').forEach(button => {
    button.addEventListener('click', () => scene?.rotateView(button.dataset.rotate === '-1' ? -1 : 1));
  });
  controls.querySelector('[data-reset-view]')?.addEventListener('click', reset);

  const resize = () => scene?.resize(viewport.clientWidth, viewport.clientHeight);
  const observation = new ResizeObserver(resize);
  function fallback() {
    scene?.dispose();
    scene = undefined;
    observation.disconnect();
    stopRoll();
    result.hidden = true;
    controls.hidden = true;
    help.hidden = true;
    element.dataset.view = 'fallback';
  }
  canvas.addEventListener('webglcontextlost', fallback);
  motion.addEventListener('change', () => {
    playback.setReducedMotion(motion.matches);
    if (motion.matches && wasRolling) reset();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && wasRolling) reset();
  });
  window.addEventListener('pagehide', (event) => {
    reset();
    playback.cancel();
    if (!event.persisted) {
      sceneAvailable = false;
      observation.disconnect();
      scene?.dispose();
      playback.dispose();
    }
  });
  window.addEventListener('pageshow', (event) => { if (event.persisted) resize(); });

  import('./scene').then(({ createLandscapeScene }) => {
    if (!sceneAvailable) return;
    scene = createLandscapeScene(canvas);
    element.dataset.view = 'ready';
    controls.hidden = false;
    help.hidden = false;
    resize();
    observation.observe(viewport);
  }).catch(fallback);
}
