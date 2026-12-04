interface Station {
  element: HTMLElement;
  details: HTMLDetailsElement;
  summary: HTMLElement;
  panel: HTMLElement;
}

function overlapArea(a: { left: number; top: number; right: number; bottom: number }, b: DOMRect) {
  const width = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const height = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return width * height;
}

export function mountJourney(section: HTMLElement) {
  const strip = section.querySelector<HTMLElement>('[data-journey-pan]');
  if (!strip) return;

  const stations = Array.from(section.querySelectorAll<HTMLElement>('[data-journey-station]'), element => ({
    element,
    details: element.querySelector<HTMLDetailsElement>('details')!,
    summary: element.querySelector<HTMLElement>('[data-journey-summary]')!,
    panel: element.querySelector<HTMLElement>('[data-journey-detail]')!,
  }));
  let active: Station | undefined;
  let hovered: Station | undefined;
  let pinned = false;
  let restoredFocus = false;
  let dismissal = 0;
  let frame = 0;
  let inView = false;

  function close() {
    clearTimeout(dismissal);
    if (active) {
      active.details.open = false;
      active.summary.setAttribute('aria-expanded', 'false');
    }
    active = undefined;
    pinned = false;
  }

  function position() {
    if (!active || !strip) return;
    const anchor = active.summary.getBoundingClientRect();
    const scrollport = strip.getBoundingClientRect();
    if (anchor.right <= scrollport.left || anchor.left >= scrollport.right
      || anchor.bottom <= 0 || anchor.top >= innerHeight) {
      close();
      return;
    }

    const margin = 10;
    const gap = 7;
    const viewportWidth = document.documentElement.clientWidth;
    const width = active.panel.offsetWidth;
    const height = active.panel.offsetHeight;
    const centeredX = (anchor.left + anchor.right - width) / 2;
    const centeredY = (anchor.top + anchor.bottom - height) / 2;
    const above = { left: centeredX, top: anchor.top - height - gap };
    const below = { left: centeredX, top: anchor.bottom + gap };
    const vertical = active.element.dataset.side === 'below' ? [below, above] : [above, below];
    const candidates = [
      ...vertical,
      { left: anchor.right + gap, top: centeredY },
      { left: anchor.left - width - gap, top: centeredY },
    ];
    const visibleMarkers = stations.filter(station => station !== active)
      .map(station => station.summary.getBoundingClientRect())
      .filter(marker => marker.right > scrollport.left && marker.left < scrollport.right);

    const placed = candidates.map(candidate => {
      const left = Math.max(margin, Math.min(candidate.left, viewportWidth - width - margin));
      const top = Math.max(margin, Math.min(candidate.top, innerHeight - height - margin));
      const bounds = { left, top, right: left + width, bottom: top + height };
      // Prefer the bank-facing edge, then keep every other visible station clear.
      const overlap = overlapArea(bounds, anchor) * 4
        + visibleMarkers.reduce((total, marker) => total + overlapArea(bounds, marker), 0);
      return { left, top, overlap };
    });
    const best = placed.reduce((choice, candidate) => candidate.overlap < choice.overlap ? candidate : choice);
    active.panel.style.setProperty('--detail-left', `${best.left}px`);
    active.panel.style.setProperty('--detail-top', `${best.top}px`);
  }

  function reveal(station: Station, keepOpen = false) {
    clearTimeout(dismissal);
    if (active !== station) close();
    active = station;
    pinned = keepOpen;
    station.details.open = true;
    station.summary.setAttribute('aria-expanded', 'true');
    position();
  }

  function dismissLater() {
    clearTimeout(dismissal);
    dismissal = window.setTimeout(() => {
      if (active && !pinned && active !== hovered && !active.details.contains(document.activeElement)) close();
    }, 220);
  }

  function positionOnFrame() {
    if (!active || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      position();
    });
  }

  function updatePanDescription() {
    if (strip.scrollWidth > strip.clientWidth) strip.setAttribute('aria-describedby', 'journey-pan-hint');
    else strip.removeAttribute('aria-describedby');
  }

  for (const station of stations) {
    station.summary.setAttribute('aria-expanded', 'false');
    station.details.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'mouse') return;
      hovered = station;
      clearTimeout(dismissal);
      if (!active || (!pinned && !active.details.contains(document.activeElement))) reveal(station);
    });
    station.details.addEventListener('pointerleave', event => {
      if (event.pointerType !== 'mouse') return;
      hovered = undefined;
      dismissLater();
    });
    station.summary.addEventListener('focus', () => {
      if (!restoredFocus && active !== station) reveal(station);
    });
    station.details.addEventListener('focusout', dismissLater);
    station.summary.addEventListener('click', event => {
      event.preventDefault();
      if (active === station && pinned) close();
      else reveal(station, true);
    });
  }

  document.addEventListener('pointerdown', event => {
    if (active && !active.details.contains(event.target as Node)) close();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !active) return;
    event.preventDefault();
    const trigger = active.summary;
    const returnsFocus = active.details.contains(document.activeElement);
    close();
    if (returnsFocus) {
      restoredFocus = true;
      trigger.focus({ preventScroll: true });
      restoredFocus = false;
    }
  });
  window.addEventListener('scroll', positionOnFrame, { passive: true });
  window.addEventListener('resize', () => {
    updatePanDescription();
    positionOnFrame();
  }, { passive: true });
  strip.addEventListener('scroll', positionOnFrame, { passive: true });
  updatePanDescription();

  function syncMotion() {
    section.dataset.motionActive = String(inView && !document.hidden);
  }
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      syncMotion();
    });
    observer.observe(strip);
  } else {
    inView = true;
    syncMotion();
  }
  document.addEventListener('visibilitychange', syncMotion);
  window.addEventListener('pagehide', () => {
    close();
    hovered = undefined;
    cancelAnimationFrame(frame);
    frame = 0;
  });
  section.dataset.journeyEnhanced = '';
}
