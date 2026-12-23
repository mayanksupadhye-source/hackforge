import { escapeHtml, renderIcons } from './ui.js';

let activeProvider = () => [];

export function setCommandPaletteProvider(fn) {
  activeProvider = typeof fn === 'function' ? fn : () => [];
}

export function openCommandPalette() {
  if (document.getElementById('hf-cmd-backdrop')) return;
  const items = activeProvider();
  if (!items.length) return;

  let selectedIdx = 0;
  let filtered = [...items];

  const backdrop = document.createElement('div');
  backdrop.className = 'cmd-backdrop';
  backdrop.id = 'hf-cmd-backdrop';
  backdrop.innerHTML = `
    <div class="cmd-palette" role="dialog" aria-label="Command Palette">
      <div class="cmd-input-row">
        <i data-lucide="search" style="width:17px;height:17px;color:var(--accent-primary-bright);"></i>
        <input id="hf-cmd-input" class="cmd-input" type="text" placeholder="Jump to tab, task, project, or action…" autocomplete="off" />
        <span class="badge badge-neutral mono" style="font-size:0.68rem;">ESC</span>
      </div>
      <div class="cmd-results" id="hf-cmd-results"></div>
    </div>
  `;

  document.body.appendChild(backdrop);
  renderIcons();

  const input = backdrop.querySelector('#hf-cmd-input');
  const resultsEl = backdrop.querySelector('#hf-cmd-results');

  const close = () => backdrop.remove();

  const renderList = () => {
    if (!filtered.length) {
      resultsEl.innerHTML = `<div class="muted" style="padding:20px;text-align:center;font-size:0.86rem;">No matching commands.</div>`;
      return;
    }
    resultsEl.innerHTML = filtered
      .slice(0, 14)
      .map(
        (item, idx) => `
      <button class="cmd-item ${idx === selectedIdx ? 'selected' : ''}" data-cmd-idx="${idx}">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;">
          <i data-lucide="${escapeHtml(item.icon || 'arrow-right')}" style="width:15px;height:15px;flex-shrink:0;"></i>
          <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.label)}</span>
        </div>
        ${item.group ? `<span class="badge badge-neutral" style="font-size:0.68rem;">${escapeHtml(item.group)}</span>` : ''}
      </button>
    `
      )
      .join('');
    renderIcons();

    resultsEl.querySelectorAll('[data-cmd-idx]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const chosen = filtered[Number(btn.dataset.cmdIdx)];
        close();
        chosen?.run?.();
      })
    );
  };

  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    filtered = !q
      ? [...items]
      : items.filter((it) => `${it.label} ${it.group || ''}`.toLowerCase().includes(q));
    selectedIdx = 0;
    renderList();
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      selectedIdx = Math.min(filtered.length - 1, selectedIdx + 1);
      renderList();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      selectedIdx = Math.max(0, selectedIdx - 1);
      renderList();
    } else if (e.key === 'Enter' && filtered[selectedIdx]) {
      e.preventDefault();
      const chosen = filtered[selectedIdx];
      close();
      chosen?.run?.();
    }
  });

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  renderList();
  input.focus();
}

export function initCommandPaletteHotkey() {
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette();
    }
  });
}
