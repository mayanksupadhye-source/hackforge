import { api } from './api.js';
import { escapeHtml, formatRelativeTime, renderIcons, showToast } from './ui.js';

const BROWSER_PREF_KEY = 'hf_browser_notifications_enabled';

let cachedNotifications = [];
let unreadCount = 0;
let lastKnownTopId = null;
let pollTimer = null;

export function isBrowserNotifEnabled() {
  return (
    typeof Notification !== 'undefined' &&
    Notification.permission === 'granted' &&
    localStorage.getItem(BROWSER_PREF_KEY) === 'true'
  );
}

export async function toggleBrowserNotifications(enable) {
  if (typeof Notification === 'undefined') {
    showToast('Browser notifications are not supported on this device.', 'warning');
    return false;
  }

  if (!enable) {
    localStorage.setItem(BROWSER_PREF_KEY, 'false');
    showToast('Browser notifications disabled. In-app notifications remain active.', 'info');
    return false;
  }

  if (Notification.permission === 'denied') {
    showToast('Browser notifications are blocked in your browser site settings.', 'warning');
    return false;
  }

  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (perm === 'granted') {
    localStorage.setItem(BROWSER_PREF_KEY, 'true');
    showToast('Browser notifications enabled.', 'success');
    return true;
  }

  localStorage.setItem(BROWSER_PREF_KEY, 'false');
  showToast('Notification permission was not granted.', 'info');
  return false;
}

export async function fetchNotifications({ silent = true, onNavigate } = {}) {
  try {
    const data = await api.get('/api/notifications');
    const prevUnread = unreadCount;
    cachedNotifications = data.notifications || [];
    unreadCount = data.unreadCount || 0;

    const top = cachedNotifications[0];
    if (
      top &&
      !top.isRead &&
      lastKnownTopId &&
      top._id !== lastKnownTopId &&
      isBrowserNotifEnabled()
    ) {
      try {
        new Notification(top.title, { body: top.message, tag: top._id });
      } catch {
        // Ignore browser notification errors
      }
    }
    if (top) lastKnownTopId = top._id;

    updateNotificationBellDOM(unreadCount > prevUnread);
    if (document.getElementById('hf-notif-dropdown')) {
      renderDropdownItems(onNavigate);
    }
  } catch (err) {
    if (!silent) showToast(err.message, 'error');
  }
}

export function startNotificationPolling(onNavigate) {
  stopNotificationPolling();
  fetchNotifications({ silent: true, onNavigate });
  pollTimer = setInterval(() => {
    fetchNotifications({ silent: true, onNavigate });
  }, 25000);
}

export function stopNotificationPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  cachedNotifications = [];
  unreadCount = 0;
  lastKnownTopId = null;
}

function updateNotificationBellDOM(shouldRing = false) {
  const badge = document.getElementById('hf-notif-badge');
  const bellBtn = document.getElementById('hf-notif-bell');
  if (badge) {
    if (unreadCount > 0) {
      badge.style.display = 'grid';
      badge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
    } else {
      badge.style.display = 'none';
    }
  }
  if (bellBtn && shouldRing) {
    bellBtn.classList.remove('bell-ringing');
    void bellBtn.offsetWidth;
    bellBtn.classList.add('bell-ringing');
  }
}

function renderDropdownItems(onNavigate) {
  const listEl = document.getElementById('hf-notif-list');
  if (!listEl) return;

  if (!cachedNotifications.length) {
    listEl.innerHTML = `
      <div style="padding:32px 16px;text-align:center;">
        <i data-lucide="bell-off" style="width:24px;height:24px;color:var(--text-muted);margin:0 auto 8px;"></i>
        <p class="muted" style="font-size:0.84rem;">You're all caught up.</p>
      </div>
    `;
    renderIcons();
    return;
  }

  listEl.innerHTML = cachedNotifications
    .map(
      (n) => `
      <div class="notif-item ${n.isRead ? '' : 'unread'}" data-notif-id="${escapeHtml(n._id)}">
        <div style="flex:1;min-width:0;cursor:pointer;" data-open-notif="${escapeHtml(n._id)}">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:3px;">
            <strong style="font-size:0.83rem;color:var(--text-primary);">${escapeHtml(n.title)}</strong>
            <span class="subtle" style="font-size:0.7rem;white-space:nowrap;">${escapeHtml(formatRelativeTime(n.createdAt))}</span>
          </div>
          <p class="muted" style="font-size:0.79rem;line-height:1.4;margin-bottom:5px;">${escapeHtml(n.message)}</p>
          ${
            n.hackathonName
              ? `<span class="badge badge-neutral" style="font-size:0.68rem;padding:1px 7px;">${escapeHtml(n.hackathonName)}</span>`
              : ''
          }
        </div>
        <div style="display:flex;flex-direction:column;gap:4px;">
          ${
            !n.isRead
              ? `<button class="btn-ghost" title="Mark as read" data-mark-read="${escapeHtml(n._id)}" style="padding:4px;border-radius:6px;">
                  <i data-lucide="check" style="width:13px;height:13px;color:var(--accent-primary-bright);"></i>
                </button>`
              : ''
          }
          <button class="btn-ghost" title="Clear notification" data-clear-notif="${escapeHtml(n._id)}" style="padding:4px;border-radius:6px;">
            <i data-lucide="x" style="width:13px;height:13px;color:var(--text-muted);"></i>
          </button>
        </div>
      </div>
    `
    )
    .join('');

  listEl.querySelectorAll('[data-mark-read]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.markRead;
      const res = await api.patch(`/api/notifications/${id}/read`);
      unreadCount = res.unreadCount;
      const target = cachedNotifications.find((x) => x._id === id);
      if (target) target.isRead = true;
      updateNotificationBellDOM(false);
      renderDropdownItems(onNavigate);
    });
  });

  listEl.querySelectorAll('[data-clear-notif]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.clearNotif;
      const res = await api.delete(`/api/notifications/${id}`);
      unreadCount = res.unreadCount;
      cachedNotifications = cachedNotifications.filter((x) => x._id !== id);
      updateNotificationBellDOM(false);
      renderDropdownItems(onNavigate);
    });
  });

  listEl.querySelectorAll('[data-open-notif]').forEach((el) => {
    el.addEventListener('click', async () => {
      const id = el.dataset.openNotif;
      const item = cachedNotifications.find((x) => x._id === id);
      if (item && !item.isRead) {
        const res = await api.patch(`/api/notifications/${id}/read`);
        unreadCount = res.unreadCount;
        item.isRead = true;
        updateNotificationBellDOM(false);
      }
      document.getElementById('hf-notif-dropdown')?.remove();
      if (item && typeof onNavigate === 'function') {
        onNavigate(item);
      }
    });
  });

  renderIcons();
}

export function renderNotificationBellHtml() {
  return `
    <div class="notif-wrapper" id="hf-notif-wrapper">
      <button class="notif-bell-btn" id="hf-notif-bell" aria-label="Notifications" title="Notifications">
        <i data-lucide="bell" style="width:18px;height:18px;"></i>
        <span class="notif-badge" id="hf-notif-badge" style="display:${unreadCount > 0 ? 'grid' : 'none'};">
          ${unreadCount > 99 ? '99+' : unreadCount}
        </span>
      </button>
    </div>
  `;
}

export function bindNotificationBell(onNavigate) {
  const wrapper = document.getElementById('hf-notif-wrapper');
  const bell = document.getElementById('hf-notif-bell');
  if (!wrapper || !bell) return;

  updateNotificationBellDOM(false);

  bell.addEventListener('click', async (e) => {
    e.stopPropagation();
    const existing = document.getElementById('hf-notif-dropdown');
    if (existing) {
      existing.remove();
      return;
    }

    const dropdown = document.createElement('div');
    dropdown.className = 'notif-dropdown';
    dropdown.id = 'hf-notif-dropdown';
    dropdown.innerHTML = `
      <div class="notif-dropdown-header">
        <div style="display:flex;align-items:center;gap:8px;">
          <strong style="font-size:0.9rem;">Notifications</strong>
          <span class="badge badge-accent" style="font-size:0.7rem;">${unreadCount} unread</span>
        </div>
        <button class="btn btn-ghost btn-sm" id="hf-mark-all-read" style="font-size:0.76rem;">
          Mark all read
        </button>
      </div>
      <div class="notif-list" id="hf-notif-list"></div>
    `;
    wrapper.appendChild(dropdown);
    renderDropdownItems(onNavigate);

    dropdown.querySelector('#hf-mark-all-read').addEventListener('click', async () => {
      await api.post('/api/notifications/read-all', {});
      unreadCount = 0;
      cachedNotifications.forEach((n) => {
        n.isRead = true;
      });
      updateNotificationBellDOM(false);
      renderDropdownItems(onNavigate);
    });

    await fetchNotifications({ silent: true, onNavigate });
  });

  document.addEventListener('click', (e) => {
    const dd = document.getElementById('hf-notif-dropdown');
    if (dd && !wrapper.contains(e.target)) {
      dd.remove();
    }
  });
}
