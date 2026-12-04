const keys = {
  theme: 'portfolio-theme-v1',
  ambient: 'portfolio-ambient-v1',
};

export function chooseTheme(saved, hour) {
  if (saved === 'day' || saved === 'night') return saved;
  return hour >= 19 || hour < 6 ? 'night' : 'day';
}

// Runs from the document head so the scene and page use the correct palette before paint.
function startPreferences(browser, chooseTheme, keys) {
  const document = browser.document;
  const root = document.documentElement;
  const read = key => {
    try { return browser.localStorage.getItem(key); }
    catch { return undefined; }
  };
  const write = (key, value) => {
    try {
      if (value === null) browser.localStorage.removeItem(key);
      else browser.localStorage.setItem(key, value);
      return true;
    }
    catch { return false; }
  };

  let manual = read(keys.theme);
  let ambient = read(keys.ambient);
  let themeUnsaved = false;
  let ambientUnsaved = false;
  const localHour = () => new browser.Date().getHours();
  let theme = chooseTheme(manual, localHour());

  function updateControls() {
    const next = theme === 'day' ? 'moonlight' : 'daylight';
    for (const button of document.querySelectorAll('[data-site-theme-toggle], [data-snowline-light]')) {
      button.setAttribute('aria-label', `Switch to ${next}`);
      button.disabled = false;
      button.hidden = false;
    }
    const snowline = document.querySelector('[data-snowline]');
    if (snowline) snowline.dataset.light = theme;
    const automatic = root.dataset.themeMode === 'auto';
    for (const button of document.querySelectorAll('[data-site-theme-auto]')) {
      button.setAttribute('aria-pressed', String(automatic));
    }
    const paused = root.dataset.ambient === 'paused';
    for (const button of document.querySelectorAll('[data-site-ambient-toggle]')) {
      button.setAttribute('aria-pressed', String(paused));
    }
    for (const controls of document.querySelectorAll('[data-site-preferences]')) controls.hidden = false;
  }

  function apply() {
    root.dataset.theme = theme;
    root.dataset.themeMode = manual === 'day' || manual === 'night' ? 'manual' : 'auto';
    root.dataset.ambient = ambient === 'paused' ? 'paused' : 'running';
    updateControls();
  }

  function refresh(themeChanged, ambientChanged, external = false) {
    if (themeChanged) {
      const value = read(keys.theme);
      if (value !== undefined && (!themeUnsaved || external)) manual = value;
      theme = chooseTheme(manual, localHour());
    }
    if (ambientChanged) {
      const value = read(keys.ambient);
      if (value !== undefined && (!ambientUnsaved || external)) ambient = value;
    }
    apply();
  }

  apply();
  document.addEventListener('DOMContentLoaded', updateControls, { once: true });
  browser.addEventListener('pageshow', event => {
    if (event.persisted) refresh(true, true);
  });
  document.addEventListener('astro:page-load', () => refresh(true, true));
  browser.addEventListener('storage', event => {
    try { if (event.storageArea !== browser.localStorage) return; }
    catch { return; }
    const themeChanged = event.key === keys.theme || event.key === null;
    const ambientChanged = event.key === keys.ambient || event.key === null;
    if (themeChanged || ambientChanged) refresh(themeChanged, ambientChanged, true);
  });

  document.addEventListener('click', event => {
    const target = event.target;
    if (!target?.closest) return;
    if (target.closest('[data-site-theme-toggle], [data-snowline-light]')) {
      manual = theme = theme === 'day' ? 'night' : 'day';
      themeUnsaved = !write(keys.theme, manual);
      apply();
    }
    else if (target.closest('[data-site-theme-auto]')) {
      manual = null;
      themeUnsaved = !write(keys.theme, null);
      theme = chooseTheme(manual, localHour());
      apply();
    }
    else if (target.closest('[data-site-ambient-toggle]')) {
      ambient = ambient === 'paused' ? null : 'paused';
      ambientUnsaved = !write(keys.ambient, ambient);
      apply();
    }

    for (const settings of document.querySelectorAll('[data-site-preferences][open]')) {
      if (!settings.contains(target)) settings.open = false;
    }
  });

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const settings = document.querySelector('[data-site-preferences][open]');
    if (!settings) return;
    event.preventDefault();
    settings.open = false;
    settings.querySelector('summary').focus();
  });
}

export const preferencesScript = `(${startPreferences})(window,${chooseTheme},${JSON.stringify(keys)});`;
