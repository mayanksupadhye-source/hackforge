export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

export function formatDate(dateVal) {
  if (!dateVal) return '—';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatShortDate(dateVal) {
  if (!dateVal) return '—';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatDateTime(dateVal) {
  if (!dateVal) return '—';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeTime(dateVal) {
  if (!dateVal) return '';
  const diffSec = Math.floor((Date.now() - new Date(dateVal).getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return formatShortDate(dateVal);
}

export function toDateInputValue(dateVal) {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export function getInitials(name) {
  const parts = String(name || 'HF').trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return String(name || 'HF').slice(0, 2).toUpperCase();
}

export function renderHackathonLogo(h, sizePx = 48, animated = true) {
  const safeName = escapeHtml(h?.name || 'Hackathon');
  const inner = h?.logoUrl
    ? `<img src="${escapeHtml(h.logoUrl)}" alt="${safeName} logo" class="hack-logo" style="width:${sizePx}px;height:${sizePx}px;" />`
    : `<div class="hack-logo-fallback" style="width:${sizePx}px;height:${sizePx}px;">${escapeHtml(
        getInitials(h?.name || 'HF')
      )}</div>`;
  if (!animated) return inner;
  return `<div class="logo-orbital-frame" style="width:${sizePx}px;height:${sizePx}px;">${inner}<span class="logo-orbital-ring"></span></div>`;
}

export function renderBrandLogo(sizePx = 36) {
  return `<span class="brand-logo-wrap" style="width:${sizePx}px;height:${sizePx}px;"><img src="/assets/logo.png" alt="HACKFORGE" class="brand-logo-img" /></span>`;
}

export function renderRingGauge(percent = 0, size = 46, stroke = 4) {
  const pct = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const offset = circ - (pct / 100) * circ;
  return `
    <div class="ring-gauge" style="width:${size}px;height:${size}px;">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="var(--border-subtle)" stroke-width="${stroke}" />
        <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="url(#hfRingGrad)" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${offset}" style="transition: stroke-dashoffset 0.8s cubic-bezier(0.22,1,0.36,1);" />
        <defs>
          <linearGradient id="hfRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#38bdf8" />
            <stop offset="60%" stop-color="#2563eb" />
            <stop offset="100%" stop-color="#06b6d4" />
          </linearGradient>
        </defs>
      </svg>
      <span class="ring-gauge-label">${pct}%</span>
    </div>
  `;
}

export const TASK_STATUS_META = {
  backlog: { label: 'Backlog', cls: 'badge-neutral', icon: 'layers' },
  not_started: { label: 'Not Started', cls: 'badge-neutral', icon: 'circle' },
  in_progress: { label: 'In Progress', cls: 'badge-accent', icon: 'loader' },
  under_review: { label: 'Under Review', cls: 'badge-cyan', icon: 'eye' },
  blocked: { label: 'Blocked', cls: 'badge-danger', icon: 'alert-octagon' },
  completed: { label: 'Completed', cls: 'badge-success', icon: 'check-circle-2' },
};

export const PRIORITY_META = {
  critical: { label: 'Critical', cls: 'badge-danger', icon: 'flame' },
  high: { label: 'High', cls: 'badge-warning', icon: 'arrow-up' },
  medium: { label: 'Medium', cls: 'badge-accent', icon: 'minus' },
  low: { label: 'Low', cls: 'badge-neutral', icon: 'arrow-down' },
};

export function statusBadge(status) {
  const meta = TASK_STATUS_META[status] || {
    label: String(status || 'Unknown').replace(/_/g, ' '),
    cls: 'badge-neutral',
    icon: 'circle',
  };
  return `<span class="badge ${meta.cls}"><i data-lucide="${meta.icon}" style="width:12px;height:12px;"></i>${escapeHtml(meta.label)}</span>`;
}

export function hackathonStatusBadge(status) {
  const map = {
    planning: { label: 'Planning', cls: 'badge-cyan' },
    active: { label: 'Active', cls: 'badge-success' },
    completed: { label: 'Completed', cls: 'badge-accent' },
    archived: { label: 'Archived', cls: 'badge-neutral' },
  };
  const m = map[status] || { label: status, cls: 'badge-neutral' };
  return `<span class="badge ${m.cls}"><span class="badge-dot"></span>${escapeHtml(m.label)}</span>`;
}

export function priorityBadge(priority) {
  const meta = PRIORITY_META[priority] || PRIORITY_META.medium;
  return `<span class="badge ${meta.cls}"><i data-lucide="${meta.icon}" style="width:12px;height:12px;"></i>${escapeHtml(meta.label)}</span>`;
}

export function healthBadge(health) {
  if (!health) return '';
  const map = {
    on_track: 'badge-success',
    needs_attention: 'badge-warning',
    at_risk: 'badge-danger',
    completed: 'badge-accent',
  };
  return `<span class="badge ${map[health.key] || 'badge-neutral'}"><span class="badge-dot"></span>${escapeHtml(health.label)}</span>`;
}

export function deadlineBadge(dm) {
  if (!dm) return '';
  let cls = 'badge-neutral';
  let icon = 'calendar';
  if (dm.urgency === 'overdue') {
    cls = 'badge-danger';
    icon = 'alert-triangle';
  } else if (dm.urgency === 'today') {
    cls = 'badge-warning';
    icon = 'clock';
  } else if (dm.urgency === 'soon') {
    cls = 'badge-cyan';
    icon = 'clock';
  } else if (dm.urgency === 'completed') {
    cls = 'badge-success';
    icon = 'check';
  }
  return `<span class="badge ${cls}"><i data-lucide="${icon}" style="width:12px;height:12px;"></i>${escapeHtml(dm.label)}</span>`;
}

export function showToast(message, type = 'info', durationMs = 4200) {
  const root = document.getElementById('toast-root');
  if (!root) return;

  const iconMap = {
    success: 'check-circle-2',
    error: 'alert-circle',
    warning: 'alert-triangle',
    info: 'info',
  };
  const colorMap = {
    success: '#34d399',
    error: '#f87171',
    warning: '#fbbf24',
    info: '#38bdf8',
  };

  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `
    <span class="toast-icon" style="color:${colorMap[type] || colorMap.info}">
      <i data-lucide="${iconMap[type] || 'info'}" style="width:18px;height:18px;"></i>
    </span>
    <span class="toast-msg">${escapeHtml(message)}</span>
    <button class="btn-ghost" aria-label="Dismiss notification" style="padding:2px 4px;border-radius:6px;">
      <i data-lucide="x" style="width:14px;height:14px;"></i>
    </button>
  `;

  const closeBtn = el.querySelector('button');
  const remove = () => {
    if (el.parentNode) el.remove();
  };
  closeBtn.addEventListener('click', remove);
  root.appendChild(el);
  renderIcons();

  setTimeout(remove, durationMs);
}

export function closeModal() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}

export function openModal({ title, subtitle = '', bodyHtml, footerHtml = '', size = 'md', onMount }) {
  const root = document.getElementById('modal-root');
  if (!root) return;

  root.innerHTML = `
    <div class="modal-backdrop" id="hf-modal-backdrop">
      <div class="modal-card ${size === 'lg' ? 'modal-lg' : ''}" role="dialog" aria-modal="true">
        <div class="modal-header">
          <div>
            <h3 style="font-size:1.1rem;font-weight:700;">${escapeHtml(title)}</h3>
            ${subtitle ? `<p class="muted" style="font-size:0.82rem;margin-top:2px;">${escapeHtml(subtitle)}</p>` : ''}
          </div>
          <button class="btn btn-ghost btn-icon" id="hf-modal-close" aria-label="Close modal">
            <i data-lucide="x" style="width:18px;height:18px;"></i>
          </button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
      </div>
    </div>
  `;

  const backdrop = document.getElementById('hf-modal-backdrop');
  const closeBtn = document.getElementById('hf-modal-close');
  closeBtn.addEventListener('click', closeModal);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });

  renderIcons();
  if (typeof onMount === 'function') {
    onMount(root);
  }
}

export async function copyToClipboard(text, label = 'Copied to clipboard.') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label, 'success');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast(label, 'success');
  }
}
