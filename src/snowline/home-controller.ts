import { renderMemory } from './memory-view';
import { readTerrainPoint, snowlineViewBox } from './profile.mjs';
import { recall } from './recall-model.mjs';
import { movingStates, positionBetween, startingStates, stateAtPoint, statePositions } from './recall-terrain.mjs';
import { buildJourney, sampleJourney, snowlineTiming } from './playback.mjs';
import { scarfMotion, scarfTailPath, waveAngle } from './skier-rig.mjs';

const randomState = (choices: readonly string[]) => choices[Math.floor(Math.random() * choices.length)];
const unlinked = 'No page linked to this memory.';
const restingScarf = scarfTailPath(0, 0);

export function mountSnowline(scene: HTMLElement) {
  const terrain = scene.querySelector<SVGPathElement>('[data-snowline-terrain]');
  const skier = scene.querySelector<HTMLButtonElement>('[data-snowline-skier]');
  const body = skier?.querySelector<SVGGElement>('[data-skier-body]');
  const arm = skier?.querySelector<SVGGElement>('[data-skier-wave-arm]');
  const scarf = skier?.querySelector<SVGPathElement>('[data-skier-scarf-tail]');
  const light = scene.querySelector<HTMLButtonElement>('[data-snowline-light]');
  const hint = scene.querySelector<HTMLElement>('[data-snowline-hint]');
  const drawer = scene.querySelector<HTMLElement>('[data-memory-drawer]');
  const toggle = scene.querySelector<HTMLButtonElement>('[data-snowline-action="drawer-toggle"]');
  const close = scene.querySelector<HTMLButtonElement>('[data-snowline-action="drawer-close"]');
  const toast = scene.querySelector<HTMLElement>('[data-snowline-notice]');
  const outsideStay = scene.querySelector<HTMLButtonElement>('[data-snowline-stay]');
  if (!terrain || !skier || !body || !arm || !scarf || !light || !hint || !drawer || !toggle || !close || !toast || !outsideStay) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const destinations = new Map(Array.from(scene.querySelectorAll<HTMLAnchorElement>('[data-snowline-checkpoint]'), link => [link.dataset.memory, link]));
  const inspection = import.meta.env.DEV ? scene.querySelector<SVGGElement>('[data-snowline-projection]') : null;
  let history: ReturnType<typeof recall> = [];
  let pending: HTMLAnchorElement | undefined;
  let frame = 0;
  let navigationTimer = 0;
  let noticeTimer = 0;
  let generation = 0;
  let status = '';
  let notice = '';
  let running = false;
  let direction = 1;
  let currentPoint = statePositions.get(startingStates[0]);
  let frameAspect = 1;
  let touchStart: { x: number; y: number } | undefined;

  function render() {
    renderMemory(scene, history, { running, status, pending: Boolean(pending) });
    toast!.textContent = drawer!.hidden ? notice : '';
    outsideStay!.hidden = !drawer!.hidden || !pending || !reduced.matches;
  }

  function place(point: typeof currentPoint, facing: number = direction) {
    currentPoint = point;
    direction = facing;
    const slope = point.slope * frameAspect;
    const angle = Math.max(-63, Math.min(63, Math.atan(slope) * 180 / Math.PI));
    skier!.style.setProperty('--skier-x', `${point.x / snowlineViewBox.width * 100}%`);
    skier!.style.setProperty('--skier-y', `${point.y / snowlineViewBox.height * 100}%`);
    skier!.style.setProperty('--skier-angle', `${angle}deg`);
    skier!.style.setProperty('--skier-direction', String(facing));
    const crouch = running ? Math.min(1, .27 + Math.abs(slope) * .45) : 0;
    body!.setAttribute('transform', `rotate(${-.24 * angle * facing}) skewX(${-7 * crouch}) scale(1 ${1 - .14 * crouch})`);
  }

  function stopPose() {
    cancelAnimationFrame(frame);
    frame = 0;
    arm!.removeAttribute('transform');
    scarf!.setAttribute('d', restingScarf);
    skier!.dataset.pose = 'idle';
  }

  function cancel() {
    generation++;
    stopPose();
    clearTimeout(navigationTimer);
    clearTimeout(noticeTimer);
    pending = undefined;
    notice = '';
    running = false;
  }

  function wave() {
    if (reduced.matches || document.hidden) return;
    const token = generation;
    const start = performance.now();
    skier!.dataset.pose = 'waving';

    function tick(time: number) {
      if (token !== generation) return;
      const progress = (time - start) / snowlineTiming.wave;
      if (progress >= 1 || reduced.matches || document.hidden) {
        stopPose();
        return;
      }
      // The parent translates to the shoulder, so the child rotates around (0, 0).
      arm!.setAttribute('transform', `rotate(${waveAngle(progress)})`);
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }

  function preview(trace: ReturnType<typeof recall>) {
    cancel();
    history = trace.slice(0, 1);
    status = trace.length === 1 ? 'Already stable.' : '';
    scene.dataset.recallPhase = 'idle';
    const start = statePositions.get(trace[0].bits);
    const next = trace[1] && statePositions.get(trace[1].bits);
    place(start, next ? Math.sign(next.x - start.x) : direction);
    render();
  }

  function idleExample() {
    preview(recall(randomState(startingStates)));
    wave();
  }

  function scheduleNavigation(token: number) {
    clearTimeout(navigationTimer);
    const delay = drawer!.hidden && !reduced.matches ? snowlineTiming.closedNavigation : snowlineTiming.openNavigation;
    navigationTimer = window.setTimeout(() => {
      if (pending && token === generation) location.assign(pending.href);
    }, delay);
  }

  function settle() {
    running = false;
    scene.dataset.recallPhase = 'settled';
    scarf!.setAttribute('d', restingScarf);
    const finalBits = history.at(-1)!.bits;
    place(statePositions.get(finalBits));
    wave();
    pending = destinations.get(finalBits);
    status = pending ? `Recalled: ${pending.getAttribute('aria-label')}` : unlinked;
    notice = status;
    if (pending) scheduleNavigation(generation);
    else noticeTimer = window.setTimeout(() => { notice = ''; render(); }, snowlineTiming.notice);
    render();
  }

  function run(bits: string) {
    const trace = recall(bits);
    preview(trace);
    const token = generation;
    if (trace.length === 1 || reduced.matches) {
      history = trace;
      settle();
      return;
    }

    const positions = trace.map(step => statePositions.get(step.bits));
    const journey = buildJourney(positions, positionBetween);
    running = true;
    scene.dataset.recallPhase = 'running';
    skier!.dataset.pose = 'skiing';
    status = 'Recalling…';
    render();
    const start = performance.now();
    let previousElapsed = 0;
    let amplitude = scarfMotion.idleAmplitude;

    function tick(time: number) {
      if (token !== generation) return;
      const elapsed = time - start;
      const sample = sampleJourney(journey, elapsed, positions, positionBetween);
      const interval = Math.max(1, elapsed - previousElapsed);
      const speed = Math.hypot(sample.point.x - currentPoint.x, sample.point.y - currentPoint.y) / interval;
      const travel = Math.min(1, speed / scarfMotion.briskSpeed);
      const desiredAmplitude = scarfMotion.idleAmplitude + travel * (scarfMotion.travelAmplitude - scarfMotion.idleAmplitude);
      amplitude += (desiredAmplitude - amplitude) * (1 - Math.exp(-interval / scarfMotion.responseMs));
      previousElapsed = elapsed;
      place(sample.point, sample.direction);
      const still = reduced.matches || document.hidden || scene.hasAttribute('data-wind-offscreen')
        || document.documentElement.dataset.ambient === 'paused';
      scarf!.setAttribute('d', still ? restingScarf : scarfTailPath(elapsed * scarfMotion.phasePerMs, amplitude));
      if (sample.step + 1 > history.length) {
        history = trace.slice(0, sample.step + 1);
        if (!sample.complete) render();
      }
      if (sample.complete) settle();
      else frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }

  function stay() {
    if (!pending) return;
    const restoreFocus = document.activeElement?.matches('[data-snowline-action="stay"]');
    cancel();
    notice = status;
    render();
    if (restoreFocus) {
      const control = drawer!.hidden ? toggle : scene.querySelector<HTMLButtonElement>('[data-snowline-action="recall"]');
      control?.focus({ preventScroll: true });
    }
    noticeTimer = window.setTimeout(() => { notice = ''; render(); }, snowlineTiming.notice);
  }

  function resize() {
    const svg = terrain!.ownerSVGElement!;
    if (svg.clientWidth) frameAspect = (svg.clientHeight / snowlineViewBox.height) / (svg.clientWidth / snowlineViewBox.width);
    if (currentPoint) place(currentPoint);
  }

  function setDrawer(open: boolean) {
    drawer!.hidden = !open;
    if (open) scene.style.setProperty('--memory-height', `${drawer!.offsetHeight}px`);
    scene.dataset.drawer = open ? 'open' : 'closed';
    toggle!.setAttribute('aria-expanded', String(open));
    if (pending && open) scheduleNavigation(generation);
    render();
    (open ? close : toggle)!.focus({ preventScroll: true });
  }

  const observer = new ResizeObserver(entries => {
    if (entries.some(entry => entry.target === drawer) && !drawer!.hidden) {
      scene.style.setProperty('--memory-height', `${drawer!.offsetHeight}px`);
    }
    resize();
  });
  observer.observe(terrain.ownerSVGElement!);
  observer.observe(drawer);

  terrain.addEventListener('pointerdown', (event) => {
    touchStart = { x: event.clientX, y: event.clientY };
  });
  terrain.addEventListener('pointercancel', () => { touchStart = undefined; });
  terrain.addEventListener('click', (event) => {
    const start = touchStart;
    touchStart = undefined;
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12) return;
    const point = readTerrainPoint(terrain, event.clientX, event.clientY);
    const bits = stateAtPoint(point);
    if (!bits) return;
    if (inspection) {
      const selection = statePositions.get(bits);
      inspection.setAttribute('transform', `translate(${selection.x} ${selection.y})`);
      inspection.setAttribute('visibility', 'visible');
    }
    run(bits);
  });

  scene.addEventListener('click', (event) => {
    const target = event.target as Element;
    const bits = history.at(-1)!.bits;
    const control = target.closest<HTMLButtonElement>('[data-snowline-action]');
    if (target.closest('a[href]')) {
      if (running) preview(recall(bits));
      else if (pending) stay();
      else stopPose();
      return;
    }
    if (target.closest('[data-snowline-skier]')) { run(bits); return; }
    if (!control) return;
    switch (control.dataset.snowlineAction) {
      case 'drawer-toggle': setDrawer(drawer.hidden); break;
      case 'drawer-close': setDrawer(false); break;
      case 'preset': preview(recall(control.dataset.bits!)); break;
      case 'bit': {
        const index = Number(control.dataset.bit);
        preview(recall(bits.slice(0, index) + (bits[index] === '1' ? '0' : '1') + bits.slice(index + 1)));
        break;
      }
      case 'random': run(randomState(movingStates)); break;
      case 'recall': run(bits); break;
      case 'reset': preview(recall(randomState(startingStates))); break;
      case 'stay': stay(); break;
    }
  });

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    stay();
    if (!drawer.hidden) setDrawer(false);
  });
  document.addEventListener('visibilitychange', () => {
    scene.dataset.pageHidden = String(document.hidden);
    if (!document.hidden) return;
    if (running) preview(recall(history.at(-1)!.bits));
    else if (pending) stay();
    else stopPose();
  });
  window.addEventListener('pagehide', cancel);
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      if (!drawer.hidden) setDrawer(false);
      idleExample();
    }
  });

  scene.dataset.light = document.documentElement.dataset.theme ?? 'day';
  toggle.hidden = false;
  hint.hidden = false;
  scene.dataset.pageHidden = String(document.hidden);
  resize();
  idleExample();
  skier.hidden = false;
  scene.dataset.skiReady = '';
}
