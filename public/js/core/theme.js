import { renderIcons } from './ui.js';

const THEME_KEY = 'hf_theme';
const listeners = new Set();

export function getTheme() {
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'light' || attr === 'dark') return attr;
  const saved = localStorage.getItem(THEME_KEY);
  return saved === 'light' ? 'light' : 'dark';
}

export function onThemeChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function applyTheme(nextTheme) {
  document.documentElement.setAttribute('data-theme', nextTheme);
  document.documentElement.classList.remove('dark', 'light');
  document.documentElement.classList.add(nextTheme);
  localStorage.setItem(THEME_KEY, nextTheme);

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', nextTheme === 'light' ? '#f4f6fc' : '#05060b');
  }

  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.setAttribute('data-current-theme', nextTheme);
    btn.setAttribute('aria-label', nextTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
    const label = btn.querySelector('.theme-toggle-text');
    if (label) label.textContent = nextTheme === 'dark' ? 'Light' : 'Dark';
  });

  listeners.forEach((fn) => fn(nextTheme));
}

export function toggleTheme(sourceEvent = null) {
  const current = getTheme();
  const next = current === 'dark' ? 'light' : 'dark';

  const prefersReduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (
    !prefersReduced &&
    typeof document.startViewTransition === 'function' &&
    sourceEvent
  ) {
    const x = sourceEvent.clientX ?? window.innerWidth / 2;
    const y = sourceEvent.clientY ?? 32;
    const maxRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    document.documentElement.style.setProperty('--vt-x', `${x}px`);
    document.documentElement.style.setProperty('--vt-y', `${y}px`);
    document.documentElement.style.setProperty('--vt-r', `${maxRadius}px`);

    const transition = document.startViewTransition(() => {
      applyTheme(next);
    });
    transition.finished.catch(() => {});
    return next;
  }

  applyTheme(next);
  return next;
}

export function renderThemeToggleHtml({ compact = false } = {}) {
  const current = getTheme();
  return `
    <button
      type="button"
      class="theme-toggle-btn ${compact ? 'compact' : ''}"
      data-theme-toggle
      data-current-theme="${current}"
      aria-label="${current === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}"
      title="Toggle Dark / Light Theme"
    >
      <span class="theme-icon-orbit">
        <span class="theme-icon-sun"><i data-lucide="sun" style="width:15px;height:15px;"></i></span>
        <span class="theme-icon-moon"><i data-lucide="moon" style="width:15px;height:15px;"></i></span>
      </span>
      ${compact ? '' : `<span class="theme-toggle-text">${current === 'dark' ? 'Light' : 'Dark'}</span>`}
    </button>
  `;
}

export function bindThemeToggles(scope = document) {
  scope.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    if (btn.dataset.themeBound) return;
    btn.dataset.themeBound = '1';
    btn.addEventListener('click', (e) => {
      toggleTheme(e);
      renderIcons();
    });
  });
}
