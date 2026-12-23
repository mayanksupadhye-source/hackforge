import { api } from '../core/api.js';
import { openCommandPalette, setCommandPaletteProvider } from '../core/commandPalette.js';
import { navigate } from '../core/router.js';
import { animateCounters, animateStagger, bindLiveCountdowns } from '../core/motion.js';
import { bindThemeToggles, getTheme, renderThemeToggleHtml, toggleTheme } from '../core/theme.js';
import { renderTodoCommandWidget } from '../core/todoEngine.js';
import {
  bindNotificationBell,
  isBrowserNotifEnabled,
  renderNotificationBellHtml,
  toggleBrowserNotifications,
} from '../core/notifications.js';
import {
  closeModal,
  copyToClipboard,
  deadlineBadge,
  escapeHtml,
  formatDate,
  formatDateTime,
  formatRelativeTime,
  formatShortDate,
  getInitials,
  hackathonStatusBadge,
  healthBadge,
  openModal,
  priorityBadge,
  renderBrandLogo,
  renderHackathonLogo,
  renderIcons,
  renderRingGauge,
  showToast,
  statusBadge,
  TASK_STATUS_META,
  toDateInputValue,
} from '../core/ui.js';
import { openProjectModal, openTaskModal } from './taskModals.js';

const KANBAN_COLUMNS = [
  { key: 'backlog', label: 'Backlog' },
  { key: 'not_started', label: 'Not Started' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'under_review', label: 'Under Review' },
  { key: 'blocked', label: 'Blocked' },
  { key: 'completed', label: 'Completed' },
];

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: 'layout-dashboard' },
  { id: 'projects', label: 'Projects', icon: 'folder-kanban' },
  { id: 'tasks', label: 'All Tasks', icon: 'kanban' },
  { id: 'my-tasks', label: 'My Tasks', icon: 'check-square' },
  { id: 'team', label: 'Team', icon: 'users' },
  { id: 'timeline', label: 'Timeline', icon: 'calendar-range' },
  { id: 'activity', label: 'Activity', icon: 'activity' },
  { id: 'announcements', label: 'Announcements', icon: 'megaphone' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

export async function renderWorkspaceView(root, { slugOrId, tab = 'overview', session, onSessionChange }) {
  // Resolve hackathon public ID first so slug or ObjectId both work cleanly
  let publicHack;
  try {
    publicHack = await api.get(`/api/public/hackathons/${encodeURIComponent(slugOrId)}`);
  } catch {
    // If archived & admin is viewing, check admin hackathons list
    if (session?.isAdmin) {
      const list = await api.get('/api/admin/hackathons');
      publicHack = list.find((h) => h.slug === slugOrId || String(h._id) === slugOrId);
    }
    if (!publicHack) {
      root.innerHTML = `
        <div class="auth-page view-animate">
          <div class="empty-state" style="max-width:460px;">
            <div class="empty-icon"><i data-lucide="shield-alert"></i></div>
            <h3>Workspace Unavailable</h3>
            <p class="muted">This hackathon workspace could not be found or has been archived.</p>
            <button class="btn btn-primary btn-sm" id="ws-notfound-home">Back to Hackathons</button>
          </div>
        </div>
      `;
      renderIcons();
      root.querySelector('#ws-notfound-home').addEventListener('click', () => navigate('/'));
      return;
    }
  }

  const hackathonId = publicHack._id;

  // Enforce workspace auth before rendering
  let snapshot;
  try {
    snapshot = await api.get(`/api/workspaces/${hackathonId}/overview`);
  } catch (err) {
    if (err.status === 401 || err.status === 403) {
      showToast(err.message, 'warning');
      navigate(`/h/${publicHack.slug}/login`, { replace: true });
      return;
    }
    root.innerHTML = `
      <div class="auth-page">
        <div class="empty-state">
          <div class="empty-icon"><i data-lucide="alert-circle"></i></div>
          <h3>Failed to load workspace</h3>
          <p class="muted">${escapeHtml(err.message)}</p>
        </div>
      </div>
    `;
    renderIcons();
    return;
  }

  const isAdmin = Boolean(session?.isAdmin);
  const currentMemberId = session?.member?.memberId || null;
  const activeTab = NAV_ITEMS.some((n) => n.id === tab) ? tab : 'overview';
  let currentWorkspaceTab = activeTab;

  const uiState = {
    taskViewMode: 'todo', // 'todo' | 'kanban' | 'list'
    filterProject: '',
    filterStatus: '',
    filterPriority: '',
    filterAssignee: '',
    searchQuery: '',
    sortBy: 'urgency',
  };
  let cleanupCountdowns = () => {};

  const refreshAndRenderTab = async (nextTab = currentWorkspaceTab) => {
    snapshot = await api.get(`/api/workspaces/${hackathonId}/overview`);
    renderShell(nextTab);
  };

  const openTaskById = (taskId, defaultProjectId = '') => {
    const task = taskId ? snapshot.tasks.find((t) => String(t._id) === String(taskId)) : null;
    openTaskModal({
      hackathonId,
      task,
      projects: snapshot.projects,
      members: snapshot.members,
      allTasks: snapshot.tasks,
      isAdmin,
      currentMemberId,
      defaultProjectId,
      onSaved: () => refreshAndRenderTab(currentWorkspaceTab),
    });
  };

  const renderShell = (currentTab) => {
    currentWorkspaceTab = currentTab;
    const h = snapshot.hackathon;
    const stats = snapshot.stats;
    const myTasksCount = currentMemberId
      ? snapshot.tasks.filter(
          (t) =>
            t.status !== 'completed' &&
            (t.assignees || []).some((a) => String(a) === String(currentMemberId))
        ).length
      : 0;

    root.innerHTML = `
      <div class="shell-layout">
        <div class="sidebar-overlay" id="ws-sidebar-overlay"></div>

        <aside class="shell-sidebar" id="ws-sidebar">
          <div class="sidebar-brand">
            <a href="/" class="brand-lockup" data-nav-home>
              ${renderBrandLogo(32)}
              <span class="brand-name">HACKFORGE</span>
            </a>
            ${
              isAdmin
                ? `<button class="btn btn-ghost btn-sm" id="ws-back-admin" title="Back to Admin Command Center" style="padding:4px 8px;font-size:0.74rem;">
                    <i data-lucide="shield" style="width:13px;height:13px;"></i> Admin
                  </button>`
                : ''
            }
          </div>

          <div class="sidebar-context">
            ${renderHackathonLogo(h, 40)}
            <div style="min-width:0;flex:1;">
              <div style="font-weight:700;font-size:0.88rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(h.name)}</div>
              <div class="subtle" style="font-size:0.74rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(h.teamName)} · ${escapeHtml(h.college)}</div>
            </div>
          </div>

          <nav class="sidebar-nav" aria-label="Workspace navigation">
            <div class="nav-section-label">Workspace</div>
            ${NAV_ITEMS.map((item) => {
              let badgeVal = '';
              if (item.id === 'projects') badgeVal = snapshot.projects.length;
              if (item.id === 'tasks') badgeVal = stats.pendingTasks;
              if (item.id === 'my-tasks' && currentMemberId) badgeVal = myTasksCount;
              if (item.id === 'announcements' && snapshot.announcements.length)
                badgeVal = snapshot.announcements.length;
              return `
                <button class="nav-item ${currentTab === item.id ? 'active' : ''}" data-ws-tab="${item.id}">
                  <i data-lucide="${item.icon}" style="width:17px;height:17px;"></i>
                  <span>${item.label}</span>
                  ${badgeVal !== '' ? `<span class="nav-badge">${badgeVal}</span>` : ''}
                </button>
              `;
            }).join('')}
          </nav>

          <div class="sidebar-footer">
            <div style="display:flex;align-items:center;gap:10px;padding:6px 4px;">
              <span class="avatar">${escapeHtml(
                getInitials(isAdmin ? session.admin?.displayName || 'AD' : session.member?.firstName || 'TM')
              )}</span>
              <div style="min-width:0;flex:1;">
                <div style="font-size:0.83rem;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                  ${escapeHtml(isAdmin ? 'Administrator' : session.member?.fullName || session.member?.firstName)}
                </div>
                <div class="subtle" style="font-size:0.72rem;">
                  ${escapeHtml(isAdmin ? 'Full Command Access' : session.member?.memberRole || 'Team Member')}
                </div>
              </div>
            </div>
            <button class="btn btn-secondary btn-sm" id="ws-logout" style="width:100%;">
              <i data-lucide="log-out" style="width:14px;height:14px;"></i>
              ${isAdmin ? 'Back to Discovery' : 'Sign Out'}
            </button>
          </div>
        </aside>

        <div class="shell-main">
          <header class="shell-topbar">
            <div class="topbar-left">
              <button class="btn btn-ghost btn-icon mobile-menu-btn" id="ws-mobile-menu" aria-label="Open menu">
                <i data-lucide="menu" style="width:20px;height:20px;"></i>
              </button>
              <div style="min-width:0;">
                <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                  <strong class="topbar-title">
                    ${escapeHtml(NAV_ITEMS.find((n) => n.id === currentTab)?.label || 'Overview')}
                  </strong>
                  <span class="topbar-health-hide">${healthBadge(snapshot.health)}</span>
                </div>
              </div>
            </div>

            <div class="topbar-right">
              <button class="btn btn-ghost btn-sm mono topbar-icon-collapse" id="ws-cmd-btn" title="Command Palette (Ctrl+K)" aria-label="Command Palette" style="border:1px solid var(--border-subtle);font-size:0.76rem;">
                <i data-lucide="search" style="width:14px;height:14px;"></i>
                <span class="topbar-btn-label">⌘K</span>
              </button>
              ${
                snapshot.projects.length > 0
                  ? `<button class="btn btn-primary btn-sm topbar-icon-collapse" id="ws-quick-add-task" aria-label="New Task">
                      <i data-lucide="plus" style="width:15px;height:15px;"></i>
                      <span class="topbar-btn-label">New Task</span>
                    </button>`
                  : isAdmin
                  ? `<button class="btn btn-primary btn-sm topbar-icon-collapse" id="ws-quick-add-proj" aria-label="New Project">
                      <i data-lucide="folder-plus" style="width:15px;height:15px;"></i>
                      <span class="topbar-btn-label">New Project</span>
                    </button>`
                  : ''
              }
              ${renderThemeToggleHtml({ compact: true })}
              ${renderNotificationBellHtml()}
            </div>
          </header>

          <main class="shell-content view-animate" id="ws-tab-body"></main>
        </div>

        <nav class="mobile-bottom-nav" aria-label="Quick navigation">
          ${[
            { id: 'overview', label: 'Overview', icon: 'layout-dashboard' },
            { id: 'projects', label: 'Projects', icon: 'folder-kanban' },
            { id: 'tasks', label: 'Tasks', icon: 'kanban' },
            { id: 'my-tasks', label: 'Mine', icon: 'check-square' },
            { id: 'team', label: 'Team', icon: 'users' },
          ]
            .map(
              (m) => `
            <button class="mobile-bottom-btn ${currentTab === m.id ? 'active' : ''}" data-ws-tab="${m.id}">
              <i data-lucide="${m.icon}" style="width:18px;height:18px;"></i>
              <span>${m.label}</span>
            </button>
          `
            )
            .join('')}
        </nav>
      </div>
    `;

    // Bind Shell Events
    const sidebar = document.getElementById('ws-sidebar');
    const overlay = document.getElementById('ws-sidebar-overlay');
    const toggleDrawer = (open) => {
      sidebar.classList.toggle('open', open);
      overlay.classList.toggle('open', open);
    };
    document.getElementById('ws-mobile-menu')?.addEventListener('click', () => toggleDrawer(true));
    overlay?.addEventListener('click', () => toggleDrawer(false));

    root.querySelectorAll('[data-ws-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.wsTab;
        toggleDrawer(false);
        window.history.pushState({}, '', `/h/${h.slug}/${next}`);
        renderShell(next);
      });
    });

    root.querySelector('[data-nav-home]')?.addEventListener('click', (e) => {
      e.preventDefault();
      navigate('/');
    });

    root.querySelector('#ws-back-admin')?.addEventListener('click', () =>
      navigate('/admin/command-center')
    );

    root.querySelector('#ws-cmd-btn')?.addEventListener('click', openCommandPalette);
    setCommandPaletteProvider(() => [
      ...NAV_ITEMS.map((item) => ({
        label: `Go to ${item.label}`,
        group: 'Workspace',
        icon: item.icon,
        run: () => renderShell(item.id),
      })),
      ...snapshot.tasks.map((t) => ({
        label: t.title,
        group: t.projectName || 'Task',
        icon: 'check-square',
        run: () => openTaskById(t._id),
      })),
    ]);

    root.querySelector('#ws-quick-add-task')?.addEventListener('click', () => openTaskById(null));
    root.querySelector('#ws-quick-add-proj')?.addEventListener('click', () =>
      openProjectModal({ hackathonId, members: snapshot.members, onSaved: () => refreshAndRenderTab() })
    );

    root.querySelector('#ws-logout')?.addEventListener('click', async () => {
      if (isAdmin && !session?.isMember) {
        navigate('/');
        return;
      }
      await api.post('/api/auth/member/logout');
      showToast('Signed out of workspace.', 'info');
      await onSessionChange();
      navigate(`/h/${h.slug}/login`, { replace: true });
    });

    bindNotificationBell((notif) => {
      if (notif.relatedEntityType === 'task' && notif.relatedEntityId) {
        openTaskById(notif.relatedEntityId);
      } else if (notif.relatedEntityType === 'announcement') {
        renderShell('announcements');
      }
    });

    const bodyEl = document.getElementById('ws-tab-body');
    cleanupCountdowns();
    renderTabContent(currentTab, bodyEl);
    renderIcons();
    bindThemeToggles(root);
    cleanupCountdowns = bindLiveCountdowns(bodyEl);
    animateCounters(bodyEl);
    animateStagger(bodyEl, '.stagger-target');
  };

  const renderTabContent = (currentTab, bodyEl) => {
    const h = snapshot.hackathon;
    const stats = snapshot.stats;

    if (currentTab === 'overview') {
      const pinnedAnnouncements = snapshot.announcements.slice(0, 2);
      bodyEl.innerHTML = `
        <div class="surface-card spotlight-card stagger-target" style="padding:22px;margin-bottom:20px;">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:18px;">
            <div style="display:flex;align-items:center;gap:16px;min-width:0;">
              ${renderHackathonLogo(h, 62)}
              <div style="min-width:0;">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <h1 style="font-size:1.5rem;font-weight:800;">${escapeHtml(h.name)}</h1>
                  ${hackathonStatusBadge(h.status)}
                </div>
                <p class="muted" style="font-size:0.88rem;margin-top:4px;">
                  ${escapeHtml(h.college)}${h.city ? `, ${escapeHtml(h.city)}` : ''} · Team <strong>${escapeHtml(h.teamName)}</strong> · ${escapeHtml(h.ideaTitle)}
                </p>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
              ${
                h.mainDeadline
                  ? `<div class="countdown-strip" data-countdown-target="${escapeHtml(h.mainDeadline)}" title="Time remaining to main hackathon deadline"></div>`
                  : ''
              }
              ${deadlineBadge(h.deadlineMeta)}
              ${renderRingGauge(stats.completionPercentage, 58, 5)}
            </div>
          </div>
          <div style="margin-top:18px;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;">
            <div>
              <div style="display:flex;justify-content:space-between;font-size:0.78rem;margin-bottom:6px;">
                <span class="muted">Task Completion</span>
                <strong class="mono">${stats.completedTasks}/${stats.totalTasks} (${stats.completionPercentage}%)</strong>
              </div>
              <div class="progress-track"><div class="progress-fill" style="width:${stats.completionPercentage}%;"></div></div>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;font-size:0.78rem;margin-bottom:6px;">
                <span class="muted">Weighted Effort Progress</span>
                <strong class="mono">${stats.completedEstimatedHours}/${stats.totalEstimatedHours}h (${stats.weightedProgressPercentage}%)</strong>
              </div>
              <div class="progress-track"><div class="progress-fill weighted" style="width:${stats.weightedProgressPercentage}%;"></div></div>
            </div>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-card spotlight-card stagger-target"><div class="kpi-top"><span>Projects</span><i data-lucide="folder" style="width:15px;height:15px;color:var(--accent-primary-bright);"></i></div><div class="kpi-value" data-count-to="${snapshot.projects.length}">${snapshot.projects.length}</div></div>
          <div class="kpi-card spotlight-card stagger-target"><div class="kpi-top"><span>Total Tasks</span><i data-lucide="layers" style="width:15px;height:15px;color:var(--accent-secondary);"></i></div><div class="kpi-value" data-count-to="${stats.totalTasks}">${stats.totalTasks}</div></div>
          <div class="kpi-card spotlight-card stagger-target"><div class="kpi-top"><span>Completed</span><i data-lucide="check-circle-2" style="width:15px;height:15px;color:var(--status-success);"></i></div><div class="kpi-value" style="color:var(--status-success);" data-count-to="${stats.completedTasks}">${stats.completedTasks}</div></div>
          <div class="kpi-card spotlight-card stagger-target"><div class="kpi-top"><span>In Progress</span><i data-lucide="loader" style="width:15px;height:15px;color:var(--accent-primary-bright);"></i></div><div class="kpi-value" data-count-to="${stats.inProgressTasks}">${stats.inProgressTasks}</div></div>
          <div class="kpi-card spotlight-card stagger-target"><div class="kpi-top"><span>Pending</span><i data-lucide="clock" style="width:15px;height:15px;color:var(--status-warning);"></i></div><div class="kpi-value" data-count-to="${stats.pendingTasks}">${stats.pendingTasks}</div></div>
          <div class="kpi-card spotlight-card stagger-target"><div class="kpi-top"><span>Overdue</span><i data-lucide="alert-triangle" style="width:15px;height:15px;color:var(--status-danger);"></i></div><div class="kpi-value" style="color:${stats.overdueTasks ? 'var(--status-danger)' : 'var(--text-primary)'};" data-count-to="${stats.overdueTasks}">${stats.overdueTasks}</div></div>
        </div>

        <div id="ws-overview-todo-root" class="stagger-target"></div>

        ${
          pinnedAnnouncements.length
            ? `<div class="panel-card stagger-target" style="margin-bottom:20px;border-color:var(--border-accent);">
                <div class="panel-header">
                  <div class="panel-title"><i data-lucide="megaphone" style="width:17px;height:17px;color:var(--accent-primary-bright);"></i>Team Announcements</div>
                  <button class="btn btn-ghost btn-sm" data-jump-tab="announcements">View all</button>
                </div>
                <div style="display:grid;gap:10px;">
                  ${pinnedAnnouncements
                    .map(
                      (a) => `
                    <div style="padding:12px 14px;border-radius:11px;background:var(--bg-subtle);border:1px solid var(--border-subtle);display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;">
                      <div>
                        <div style="display:flex;align-items:center;gap:8px;margin-bottom:3px;">
                          ${a.isPinned ? '<span class="badge badge-accent">Pinned</span>' : ''}
                          ${a.priority === 'urgent' ? '<span class="badge badge-danger">Urgent</span>' : ''}
                          <strong>${escapeHtml(a.title)}</strong>
                        </div>
                        <p class="muted" style="font-size:0.84rem;">${escapeHtml(a.message)}</p>
                      </div>
                      <span class="subtle" style="font-size:0.75rem;">${escapeHtml(formatRelativeTime(a.createdAt))}</span>
                    </div>
                  `
                    )
                    .join('')}
                </div>
              </div>`
            : ''
        }

        <div class="dashboard-2col">
          <div class="panel-card stagger-target">
            <div class="panel-header">
              <div class="panel-title"><i data-lucide="flame" style="width:17px;height:17px;color:var(--status-warning);"></i>Priority & Immediate Attention</div>
              <button class="btn btn-ghost btn-sm" data-jump-tab="tasks">All tasks</button>
            </div>
            ${
              snapshot.priorityQueue.length
                ? `<div style="display:flex;flex-direction:column;gap:10px;">
                    ${snapshot.priorityQueue
                      .map(
                        (t) => `
                      <div class="surface-card spotlight-card" style="padding:13px 15px;cursor:pointer;" data-open-task="${escapeHtml(t._id)}">
                        <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;">
                          <div>
                            <div style="font-weight:600;font-size:0.92rem;">${escapeHtml(t.title)}</div>
                            <div class="subtle" style="font-size:0.78rem;margin-top:2px;">
                              ${escapeHtml(t.projectName)} · ${escapeHtml(
                          (t.assigneeDetails || []).map((a) => a.fullName || a.firstName).join(', ') || 'Unassigned'
                        )}
                            </div>
                          </div>
                          ${priorityBadge(t.priority)}
                        </div>
                        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:9px;align-items:center;">
                          ${statusBadge(t.status)}
                          ${deadlineBadge(t.deadlineMeta)}
                          ${
                            t.intelligence?.primaryReason
                              ? `<span class="subtle" style="font-size:0.76rem;margin-left:auto;">${escapeHtml(t.intelligence.primaryReason)}</span>`
                              : ''
                          }
                        </div>
                      </div>
                    `
                      )
                      .join('')}
                  </div>`
                : `<div class="empty-state" style="padding:28px;"><p class="muted">No pending priority tasks right now.</p></div>`
            }
          </div>

          <div style="display:flex;flex-direction:column;gap:20px;">
            <div class="panel-card stagger-target">
              <div class="panel-header">
                <div class="panel-title"><i data-lucide="calendar-clock" style="width:17px;height:17px;color:var(--accent-secondary);"></i>Upcoming Deadlines</div>
              </div>
              ${
                snapshot.upcomingDeadlines.length
                  ? `<div style="display:flex;flex-direction:column;gap:9px;">
                      ${snapshot.upcomingDeadlines
                        .slice(0, 5)
                        .map(
                          (t) => `
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;border-radius:10px;background:var(--bg-subtle);cursor:pointer;" data-open-task="${escapeHtml(t._id)}">
                          <div style="min-width:0;">
                            <div style="font-size:0.86rem;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(t.title)}</div>
                            <div class="subtle" style="font-size:0.74rem;">${escapeHtml(
                            (t.assigneeDetails || []).map((a) => a.firstName).join(', ') || 'Unassigned'
                          )} · ${formatShortDate(t.deadline)}</div>
                          </div>
                          ${deadlineBadge(t.deadlineMeta)}
                        </div>
                      `
                        )
                        .join('')}
                    </div>`
                  : `<p class="muted" style="font-size:0.85rem;">No upcoming deadlines.</p>`
              }
            </div>

            <div class="panel-card stagger-target">
              <div class="panel-header">
                <div class="panel-title"><i data-lucide="activity" style="width:17px;height:17px;color:var(--accent-primary-bright);"></i>Recent Team Activity</div>
                <button class="btn btn-ghost btn-sm" data-jump-tab="activity">History</button>
              </div>
              ${
                snapshot.activities.length
                  ? `<div class="activity-rail">
                      ${snapshot.activities
                        .slice(0, 6)
                        .map(
                          (a) => `
                        <div class="activity-item">
                          <span class="activity-dot"></span>
                          <div style="font-size:0.84rem;">${escapeHtml(a.description)}</div>
                          <div class="subtle" style="font-size:0.72rem;margin-top:2px;">${escapeHtml(formatRelativeTime(a.timestamp))}</div>
                        </div>
                      `
                        )
                        .join('')}
                    </div>`
                  : `<p class="muted" style="font-size:0.85rem;">Activity will appear here as your team works.</p>`
              }
            </div>
          </div>
        </div>
      `;

      bodyEl.querySelectorAll('[data-open-task]').forEach((el) =>
        el.addEventListener('click', () => openTaskById(el.dataset.openTask))
      );
      bodyEl.querySelectorAll('[data-jump-tab]').forEach((el) =>
        el.addEventListener('click', () => renderShell(el.dataset.jumpTab))
      );

      renderTodoCommandWidget(document.getElementById('ws-overview-todo-root'), {
        isAdmin,
        currentMemberId,
        hackathonId,
        projects: snapshot.projects,
        members: snapshot.members,
        tasks: snapshot.tasks,
        canQuickAdd: snapshot.projects.length > 0,
        title: 'Sprint To-Do Queue & Quick Task Forge',
        subtitle: 'Add single or batch tasks with per-task day targets (Today, 1d, 3d, or Optional) — independent of the hackathon deadline.',
        onOpenTask: (t) => openTaskById(t._id),
        onRefresh: () => refreshAndRenderTab('overview'),
      });
    }

    if (currentTab === 'projects') {
      bodyEl.innerHTML = `
        <div class="section-header-row">
          <div>
            <h2 style="font-size:1.35rem;font-weight:800;">Projects (${snapshot.projects.length})</h2>
            <p class="muted" style="font-size:0.86rem;">Manage deliverables, modules, and feature sets for ${escapeHtml(h.name)}.</p>
          </div>
          ${
            isAdmin
              ? `<button class="btn btn-primary btn-sm" id="btn-create-project">
                  <i data-lucide="folder-plus" style="width:15px;height:15px;"></i> Create Project
                </button>`
              : ''
          }
        </div>

        ${
          snapshot.projects.length
            ? `<div class="hackathon-grid">
                ${snapshot.projects
                  .map(
                    (p, idx) => `
                  <div class="surface-card spotlight-card stagger-target" style="padding:20px;display:flex;flex-direction:column;gap:14px;--stagger-i:${idx};">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
                      <div style="display:flex;align-items:center;gap:12px;min-width:0;">
                        ${renderHackathonLogo({ name: p.name, logoUrl: p.logoUrl || h.logoUrl }, 48, true)}
                        <div style="min-width:0;">
                          <span class="badge badge-cyan" style="margin-bottom:6px;">${escapeHtml(p.category || 'Project')}</span>
                          <h3 style="font-size:1.15rem;font-weight:700;">${escapeHtml(p.name)}</h3>
                        </div>
                      </div>
                      ${renderRingGauge(p.progress.completionPercentage, 48, 4)}
                    </div>
                    <p class="muted" style="font-size:0.85rem;line-height:1.5;">${escapeHtml(p.description || 'No description added yet.')}</p>
                    <div>
                      <div style="display:flex;justify-content:space-between;font-size:0.75rem;margin-bottom:5px;">
                        <span class="subtle">${p.progress.completedTasks}/${p.progress.totalTasks} tasks done</span>
                        <span class="mono">${p.progress.weightedProgressPercentage}% effort</span>
                      </div>
                      <div class="progress-track"><div class="progress-fill" style="width:${p.progress.completionPercentage}%;"></div></div>
                    </div>
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:10px;border-top:1px solid var(--border-subtle);margin-top:auto;">
                      <div style="display:flex;align-items:center;gap:8px;">
                        ${deadlineBadge(p.deadlineMeta)}
                      </div>
                      <div style="display:flex;gap:6px;">
                        <button class="btn btn-secondary btn-sm" data-proj-tasks="${escapeHtml(p._id)}">Tasks</button>
                        ${
                          isAdmin
                            ? `<button class="btn btn-ghost btn-sm" data-edit-proj="${escapeHtml(p._id)}">Edit</button>`
                            : ''
                        }
                      </div>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>`
            : `<div class="empty-state">
                <div class="empty-icon"><i data-lucide="folder-kanban"></i></div>
                <h3>No projects created yet</h3>
                <p class="muted">Create your first project (e.g. SHIVAR or NIRDESH) to organize features and tasks.</p>
                ${isAdmin ? '<button class="btn btn-primary btn-sm" id="btn-create-project-empty">Create Project</button>' : ''}
              </div>`
        }
      `;

      bodyEl.querySelector('#btn-create-project')?.addEventListener('click', () =>
        openProjectModal({ hackathonId, members: snapshot.members, onSaved: () => refreshAndRenderTab('projects') })
      );
      bodyEl.querySelector('#btn-create-project-empty')?.addEventListener('click', () =>
        openProjectModal({ hackathonId, members: snapshot.members, onSaved: () => refreshAndRenderTab('projects') })
      );
      bodyEl.querySelectorAll('[data-edit-proj]').forEach((btn) =>
        btn.addEventListener('click', () => {
          const p = snapshot.projects.find((x) => String(x._id) === btn.dataset.editProj);
          openProjectModal({
            hackathonId,
            project: p,
            members: snapshot.members,
            onSaved: () => refreshAndRenderTab('projects'),
          });
        })
      );
      bodyEl.querySelectorAll('[data-proj-tasks]').forEach((btn) =>
        btn.addEventListener('click', () => {
          uiState.filterProject = btn.dataset.projTasks;
          renderShell('tasks');
        })
      );
    }

    if (currentTab === 'tasks') {
      const renderTasksArea = () => {
        let filtered = [...snapshot.tasks];
        if (uiState.filterProject) filtered = filtered.filter((t) => String(t.projectId) === uiState.filterProject);
        if (uiState.filterStatus) filtered = filtered.filter((t) => t.status === uiState.filterStatus);
        if (uiState.filterPriority) filtered = filtered.filter((t) => t.priority === uiState.filterPriority);
        if (uiState.filterAssignee) {
          filtered = filtered.filter((t) =>
            (t.assignees || []).some((a) => String(a) === uiState.filterAssignee)
          );
        }
        if (uiState.searchQuery.trim()) {
          const q = uiState.searchQuery.trim().toLowerCase();
          filtered = filtered.filter(
            (t) => t.title.toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q)
          );
        }

        if (uiState.sortBy === 'urgency') {
          filtered.sort((a, b) => (b.intelligence?.urgencyScore || 0) - (a.intelligence?.urgencyScore || 0));
        } else if (uiState.sortBy === 'deadline') {
          filtered.sort((a, b) => new Date(a.deadline) - new Date(b.deadline));
        } else if (uiState.sortBy === 'priority') {
          const order = { critical: 0, high: 1, medium: 2, low: 3 };
          filtered.sort((a, b) => (order[a.priority] ?? 9) - (order[b.priority] ?? 9));
        }

        const container = document.getElementById('ws-tasks-container');
        if (!container) return;

        if (uiState.taskViewMode === 'todo') {
          renderTodoCommandWidget(container, {
            isAdmin,
            currentMemberId,
            hackathonId,
            projects: snapshot.projects,
            members: snapshot.members,
            tasks: filtered,
            canQuickAdd: snapshot.projects.length > 0,
            defaultProjectId: uiState.filterProject,
            title: 'Sprint To-Do Checklist',
            subtitle: 'Tick off deliverables, assign people with role scope, or batch-launch multiple tasks.',
            onOpenTask: (t) => openTaskById(t._id),
            onRefresh: () => refreshAndRenderTab('tasks'),
          });
          return;
        }

        if (!snapshot.tasks.length) {
          container.innerHTML = `
            <div class="empty-state">
              <div class="empty-icon"><i data-lucide="check-square"></i></div>
              <h3>No tasks yet</h3>
              <p class="muted">${
                snapshot.projects.length
                  ? 'Add your first feature or task to start tracking progress.'
                  : 'Create a project first, then add tasks inside it.'
              }</p>
              ${
                snapshot.projects.length
                  ? '<button class="btn btn-primary btn-sm" id="empty-new-task">Create Task</button>'
                  : ''
              }
            </div>
          `;
          container.querySelector('#empty-new-task')?.addEventListener('click', () => openTaskById(null));
          renderIcons();
          return;
        }

        if (uiState.taskViewMode === 'kanban') {
          container.innerHTML = `
            <div class="kanban-board">
              ${KANBAN_COLUMNS.map((col) => {
                const colTasks = filtered.filter((t) => t.status === col.key);
                return `
                  <div class="kanban-col" data-kanban-col="${col.key}">
                    <div class="kanban-col-header">
                      <span>${col.label}</span>
                      <span class="badge badge-neutral">${colTasks.length}</span>
                    </div>
                    <div class="kanban-cards">
                      ${colTasks
                        .map((t) => {
                          const canMove =
                            isAdmin ||
                            (currentMemberId &&
                              (t.assignees || []).some((a) => String(a) === String(currentMemberId)));
                          return `
                          <div class="task-card" draggable="${canMove}" data-task-id="${escapeHtml(t._id)}">
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                              ${priorityBadge(t.priority)}
                              <span class="mono subtle" style="font-size:0.72rem;">${t.estimatedHours}h</span>
                            </div>
                            <div style="font-weight:600;font-size:0.88rem;line-height:1.35;">${escapeHtml(t.title)}</div>
                            <div class="subtle" style="font-size:0.74rem;">${escapeHtml(t.projectName)}</div>
                            ${
                              t.dependencyMeta?.hasUnfinishedDependencies
                                ? `<span class="badge badge-warning" style="font-size:0.68rem;">Needs ${t.dependencyMeta.unfinishedDependencyCount} prereq</span>`
                                : ''
                            }
                            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:2px;">
                              ${deadlineBadge(t.deadlineMeta)}
                              <div class="avatar-stack">
                                ${(t.assigneeDetails || [])
                                  .slice(0, 3)
                                  .map(
                                    (a) =>
                                      `<span class="avatar" title="${escapeHtml(a.fullName || a.firstName)}" style="width:24px;height:24px;font-size:0.66rem;">${escapeHtml(
                                        getInitials(a.firstName)
                                      )}</span>`
                                  )
                                  .join('')}
                              </div>
                            </div>
                          </div>
                        `;
                        })
                        .join('')}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `;

          // Drag & Drop persistence
          let draggedTaskId = null;
          container.querySelectorAll('.task-card[draggable="true"]').forEach((card) => {
            card.addEventListener('dragstart', () => {
              draggedTaskId = card.dataset.taskId;
              card.classList.add('dragging');
            });
            card.addEventListener('dragend', () => {
              card.classList.remove('dragging');
              draggedTaskId = null;
            });
          });

          container.querySelectorAll('.kanban-col').forEach((colEl) => {
            colEl.addEventListener('dragover', (e) => {
              e.preventDefault();
              colEl.classList.add('drag-over');
            });
            colEl.addEventListener('dragleave', () => colEl.classList.remove('drag-over'));
            colEl.addEventListener('drop', async (e) => {
              e.preventDefault();
              colEl.classList.remove('drag-over');
              if (!draggedTaskId) return;
              const newStatus = colEl.dataset.kanbanCol;
              const taskObj = snapshot.tasks.find((x) => String(x._id) === draggedTaskId);
              if (!taskObj || taskObj.status === newStatus) return;

              try {
                await api.patch(`/api/workspaces/${hackathonId}/tasks/${draggedTaskId}`, {
                  status: newStatus,
                });
                showToast(`Moved "${taskObj.title}" to ${TASK_STATUS_META[newStatus]?.label}.`, 'success');
                await refreshAndRenderTab('tasks');
              } catch (err) {
                showToast(err.message, 'error');
              }
            });
          });
        } else {
          container.innerHTML = `
            <div class="table-wrap">
              <table class="data-table mobile-cards">
                <thead>
                  <tr>
                    <th>Task</th>
                    <th>Project</th>
                    <th>Assignees</th>
                    <th>Priority</th>
                    <th>Status</th>
                    <th>Deadline</th>
                    <th>Est.</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered
                    .map(
                      (t) => `
                    <tr style="cursor:pointer;" data-task-id="${escapeHtml(t._id)}">
                      <td data-label="Task">
                        <div style="font-weight:600;">${escapeHtml(t.title)}</div>
                        ${
                          t.intelligence?.primaryReason
                            ? `<div class="subtle" style="font-size:0.74rem;">${escapeHtml(t.intelligence.primaryReason)}</div>`
                            : ''
                        }
                      </td>
                      <td data-label="Project">${escapeHtml(t.projectName)}</td>
                      <td data-label="Assignees">${escapeHtml((t.assigneeDetails || []).map((a) => a.fullName || a.firstName).join(', ') || 'Unassigned')}</td>
                      <td data-label="Priority">${priorityBadge(t.priority)}</td>
                      <td data-label="Status">${statusBadge(t.status)}</td>
                      <td data-label="Deadline">${deadlineBadge(t.deadlineMeta)}</td>
                      <td data-label="Est." class="mono">${t.estimatedHours}h</td>
                    </tr>
                  `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          `;
        }

        container.querySelectorAll('[data-task-id]').forEach((el) =>
          el.addEventListener('click', () => openTaskById(el.dataset.taskId))
        );
        renderIcons();
      };

      bodyEl.innerHTML = `
        <div class="section-header-row">
          <div>
            <h2 style="font-size:1.35rem;font-weight:800;">All Tasks (${snapshot.tasks.length})</h2>
            <p class="muted" style="font-size:0.86rem;">Drag cards across columns or switch to structured list filtering.</p>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <div class="segmented">
              <button class="segmented-btn ${uiState.taskViewMode === 'todo' ? 'active' : ''}" data-view-mode="todo">
                <i data-lucide="list-checks" style="width:14px;height:14px;"></i> To-Do
              </button>
              <button class="segmented-btn ${uiState.taskViewMode === 'kanban' ? 'active' : ''}" data-view-mode="kanban">
                <i data-lucide="kanban" style="width:14px;height:14px;"></i> Board
              </button>
              <button class="segmented-btn ${uiState.taskViewMode === 'list' ? 'active' : ''}" data-view-mode="list">
                <i data-lucide="list" style="width:14px;height:14px;"></i> List
              </button>
            </div>
            ${
              snapshot.projects.length
                ? `<button class="btn btn-primary btn-sm" id="tasks-add-btn">
                    <i data-lucide="plus" style="width:15px;height:15px;"></i> Add Task
                  </button>`
                : ''
            }
          </div>
        </div>

        <div class="toolbar">
          <input id="f-search" class="input search-input" type="search" value="${escapeHtml(uiState.searchQuery)}" placeholder="Search tasks…" />
          <select id="f-project" class="select">
            <option value="">All Projects</option>
            ${snapshot.projects
              .map((p) => `<option value="${escapeHtml(p._id)}" ${uiState.filterProject === String(p._id) ? 'selected' : ''}>${escapeHtml(p.name)}</option>`)
              .join('')}
          </select>
          <select id="f-priority" class="select">
            <option value="">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <select id="f-status" class="select">
            <option value="">All Statuses</option>
            ${KANBAN_COLUMNS.map((c) => `<option value="${c.key}">${c.label}</option>`).join('')}
          </select>
          <select id="f-assignee" class="select">
            <option value="">All Assignees</option>
            ${snapshot.members
              .map((m) => `<option value="${escapeHtml(m._id)}">${escapeHtml(m.fullName || m.firstName)}</option>`)
              .join('')}
          </select>
          <select id="f-sort" class="select">
            <option value="urgency">Sort: Urgency Score</option>
            <option value="deadline">Sort: Nearest Deadline</option>
            <option value="priority">Sort: Priority</option>
          </select>
        </div>

        <div id="ws-tasks-container"></div>
      `;

      bodyEl.querySelector('#tasks-add-btn')?.addEventListener('click', () =>
        openTaskById(null, uiState.filterProject)
      );
      bodyEl.querySelectorAll('[data-view-mode]').forEach((btn) =>
        btn.addEventListener('click', () => {
          uiState.taskViewMode = btn.dataset.viewMode;
          bodyEl.querySelectorAll('[data-view-mode]').forEach((b) =>
            b.classList.toggle('active', b === btn)
          );
          renderTasksArea();
        })
      );

      document.getElementById('f-search').addEventListener('input', (e) => {
        uiState.searchQuery = e.target.value;
        renderTasksArea();
      });
      document.getElementById('f-project').addEventListener('change', (e) => {
        uiState.filterProject = e.target.value;
        renderTasksArea();
      });
      document.getElementById('f-priority').addEventListener('change', (e) => {
        uiState.filterPriority = e.target.value;
        renderTasksArea();
      });
      document.getElementById('f-status').addEventListener('change', (e) => {
        uiState.filterStatus = e.target.value;
        renderTasksArea();
      });
      document.getElementById('f-assignee').addEventListener('change', (e) => {
        uiState.filterAssignee = e.target.value;
        renderTasksArea();
      });
      document.getElementById('f-sort').addEventListener('change', (e) => {
        uiState.sortBy = e.target.value;
        renderTasksArea();
      });

      renderTasksArea();
    }

    if (currentTab === 'my-tasks') {
      const myTasks = currentMemberId
        ? snapshot.tasks.filter((t) =>
            (t.assignees || []).some((a) => String(a) === String(currentMemberId))
          )
        : snapshot.tasks;

      const myPending = myTasks.filter((t) => t.status !== 'completed');
      const myOverdue = myPending.filter((t) => t.deadlineMeta?.isOverdue);
      const myCompleted = myTasks.filter((t) => t.status === 'completed');

      bodyEl.innerHTML = `
        <div class="section-header-row">
          <div>
            <h2 style="font-size:1.35rem;font-weight:800;">${
              currentMemberId ? 'My Assigned Tasks' : 'All Assigned Responsibilities (Admin View)'
            }</h2>
            <p class="muted" style="font-size:0.86rem;">Update your progress, log hours, and track upcoming deadlines.</p>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-top"><span>Active Responsibilities</span></div><div class="kpi-value" data-count-to="${myPending.length}">${myPending.length}</div></div>
          <div class="kpi-card"><div class="kpi-top"><span>Overdue</span></div><div class="kpi-value" style="color:${myOverdue.length ? 'var(--status-danger)' : 'inherit'}" data-count-to="${myOverdue.length}">${myOverdue.length}</div></div>
          <div class="kpi-card"><div class="kpi-top"><span>Completed</span></div><div class="kpi-value" style="color:var(--status-success);" data-count-to="${myCompleted.length}">${myCompleted.length}</div></div>
        </div>

        <div id="ws-mytasks-todo-root"></div>
      `;

      renderTodoCommandWidget(document.getElementById('ws-mytasks-todo-root'), {
        isAdmin,
        currentMemberId,
        hackathonId,
        projects: snapshot.projects,
        members: snapshot.members,
        tasks: myTasks,
        canQuickAdd: false,
        title: currentMemberId ? 'My Role & Assigned Deliverables' : 'All Assigned Responsibilities',
        subtitle: 'Each task shows your role instructions, target countdown, and completion status.',
        onOpenTask: (t) => openTaskById(t._id),
        onRefresh: () => refreshAndRenderTab('my-tasks'),
      });
    }

    if (currentTab === 'team') {
      bodyEl.innerHTML = `
        <div class="section-header-row">
          <div>
            <h2 style="font-size:1.35rem;font-weight:800;">Team & Workload (${snapshot.members.length})</h2>
            <p class="muted" style="font-size:0.86rem;">Clear ownership, active task distribution, and capacity status.</p>
          </div>
          ${
            isAdmin
              ? `<button class="btn btn-primary btn-sm" id="btn-add-member">
                  <i data-lucide="user-plus" style="width:15px;height:15px;"></i> Add Team Member
                </button>`
              : ''
          }
        </div>

        <div class="hackathon-grid">
          ${snapshot.workloads
            .map(
              (w, idx) => `
            <div class="surface-card spotlight-card stagger-target" style="padding:20px;display:flex;flex-direction:column;gap:14px;--stagger-i:${idx};">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
                <div style="display:flex;align-items:center;gap:12px;">
                  <span class="avatar" style="width:42px;height:42px;font-size:0.9rem;">${escapeHtml(getInitials(w.firstName))}</span>
                  <div>
                    <div style="font-weight:700;font-size:1rem;">${escapeHtml(w.fullName || w.firstName)}</div>
                    <div class="subtle" style="font-size:0.78rem;">@${escapeHtml(w.firstName)} · ${escapeHtml(w.role)}${w.specialization ? ` · ${escapeHtml(w.specialization)}` : ''}</div>
                  </div>
                </div>
                ${
                  w.isOverloaded
                    ? `<span class="badge badge-danger">Overloaded</span>`
                    : w.isActive
                    ? `<span class="badge badge-success">Active</span>`
                    : `<span class="badge badge-neutral">Revoked</span>`
                }
              </div>

              <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;text-align:center;padding:10px;border-radius:11px;background:var(--bg-subtle);">
                <div><div class="mono" style="font-weight:700;">${w.pendingCount}</div><div class="subtle" style="font-size:0.7rem;">Pending</div></div>
                <div><div class="mono" style="font-weight:700;color:var(--accent-primary-bright);">${w.inProgressCount}</div><div class="subtle" style="font-size:0.7rem;">Active</div></div>
                <div><div class="mono" style="font-weight:700;color:var(--status-success);">${w.completedCount}</div><div class="subtle" style="font-size:0.7rem;">Done</div></div>
                <div><div class="mono" style="font-weight:700;color:${w.overdueCount ? 'var(--status-danger)' : 'inherit'};">${w.overdueCount}</div><div class="subtle" style="font-size:0.7rem;">Overdue</div></div>
              </div>

              <div>
                <div style="display:flex;justify-content:space-between;font-size:0.76rem;margin-bottom:5px;">
                  <span class="muted">Remaining Estimated Effort</span>
                  <strong class="mono">${w.estimatedHoursRemaining}h</strong>
                </div>
                <div class="progress-track">
                  <div class="progress-fill" style="width:${Math.min(100, (w.estimatedHoursRemaining / 30) * 100)}%;${w.isOverloaded ? 'background:var(--status-danger);' : ''}"></div>
                </div>
              </div>

              <div style="display:flex;gap:8px;padding-top:8px;border-top:1px solid var(--border-subtle);">
                <button class="btn btn-secondary btn-sm" data-view-member-tasks="${escapeHtml(w.memberId)}">View Tasks</button>
                ${
                  isAdmin
                    ? `<button class="btn btn-ghost btn-sm" data-edit-member="${escapeHtml(w.memberId)}">Edit Role</button>`
                    : ''
                }
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      `;

      bodyEl.querySelectorAll('[data-view-member-tasks]').forEach((btn) =>
        btn.addEventListener('click', () => {
          uiState.filterAssignee = btn.dataset.viewMemberTasks;
          renderShell('tasks');
        })
      );

      bodyEl.querySelector('#btn-add-member')?.addEventListener('click', () => {
        openModal({
          title: 'Add Team Member',
          subtitle: `Issues a permanent, cryptographically secure access code for ${h.name}.`,
          bodyHtml: `
            <form id="hf-add-member-form" class="form-grid">
              <div class="form-grid-2">
                <div class="field"><label class="field-label" for="am-first">First Name (Login ID)</label><input id="am-first" class="input" required placeholder="e.g. rashi" /></div>
                <div class="field"><label class="field-label" for="am-full">Full Name</label><input id="am-full" class="input" placeholder="e.g. Rashi Sharma" /></div>
              </div>
              <div class="form-grid-2">
                <div class="field"><label class="field-label" for="am-role">Role</label><input id="am-role" class="input" value="Developer" /></div>
                <div class="field"><label class="field-label" for="am-spec">Specialization</label><input id="am-spec" class="input" placeholder="e.g. Frontend / ML / Backend" /></div>
              </div>
            </form>
          `,
          footerHtml: `
            <button class="btn btn-ghost" id="am-cancel">Cancel</button>
            <button type="submit" form="hf-add-member-form" class="btn btn-primary" id="am-submit">Add & Generate Code</button>
          `,
          onMount: (mRoot) => {
            mRoot.querySelector('#am-cancel').addEventListener('click', closeModal);
            mRoot.querySelector('#hf-add-member-form').addEventListener('submit', async (e) => {
              e.preventDefault();
              try {
                const res = await api.post(`/api/admin/hackathons/${hackathonId}/members`, {
                  firstName: mRoot.querySelector('#am-first').value,
                  fullName: mRoot.querySelector('#am-full').value,
                  role: mRoot.querySelector('#am-role').value,
                  specialization: mRoot.querySelector('#am-spec').value,
                });
                closeModal();
                openModal({
                  title: 'Access Credential Issued',
                  subtitle: 'Copy this access code now — it is hashed in MongoDB and will not be shown again.',
                  bodyHtml: `
                    <div class="credential-reveal-card">
                      <div>
                        <strong>${escapeHtml(res.member.fullName || res.member.firstName)}</strong>
                        <div class="subtle" style="font-size:0.8rem;">Login first name: <span class="mono">${escapeHtml(res.member.firstName)}</span></div>
                      </div>
                      <div style="display:flex;align-items:center;gap:8px;">
                        <span class="code-chip">${escapeHtml(res.accessCode)}</span>
                        <button class="btn btn-secondary btn-sm" id="copy-new-code">Copy</button>
                      </div>
                    </div>
                  `,
                  footerHtml: `<button class="btn btn-primary" id="done-new-code">Done</button>`,
                  onMount: (r2) => {
                    r2.querySelector('#copy-new-code').addEventListener('click', () =>
                      copyToClipboard(res.accessCode, 'Access code copied!')
                    );
                    r2.querySelector('#done-new-code').addEventListener('click', async () => {
                      closeModal();
                      await refreshAndRenderTab('team');
                    });
                  },
                });
              } catch (err) {
                showToast(err.message, 'error');
              }
            });
          },
        });
      });

      bodyEl.querySelectorAll('[data-edit-member]').forEach((btn) =>
        btn.addEventListener('click', () => {
          const member = snapshot.members.find((m) => String(m._id) === btn.dataset.editMember);
          if (!member) return;
          openModal({
            title: `Edit ${member.fullName || member.firstName}`,
            bodyHtml: `
              <form id="hf-edit-member-form" class="form-grid">
                <div class="field"><label class="field-label">Full Name</label><input id="em-full" class="input" value="${escapeHtml(member.fullName || '')}" /></div>
                <div class="field"><label class="field-label">Role</label><input id="em-role" class="input" value="${escapeHtml(member.role || '')}" /></div>
                <div class="field"><label class="field-label">Specialization</label><input id="em-spec" class="input" value="${escapeHtml(member.specialization || '')}" /></div>
              </form>
            `,
            footerHtml: `
              <button class="btn btn-danger btn-sm" id="em-remove" style="margin-right:auto;">Remove Member</button>
              <button class="btn btn-ghost" id="em-cancel">Cancel</button>
              <button type="submit" form="hf-edit-member-form" class="btn btn-primary">Save</button>
            `,
            onMount: (mRoot) => {
              mRoot.querySelector('#em-cancel').addEventListener('click', closeModal);
              mRoot.querySelector('#em-remove').addEventListener('click', async () => {
                if (!window.confirm(`Remove ${member.firstName} from this hackathon?`)) return;
                await api.delete(`/api/admin/members/${member._id}`);
                showToast('Team member removed.', 'info');
                closeModal();
                await refreshAndRenderTab('team');
              });
              mRoot.querySelector('#hf-edit-member-form').addEventListener('submit', async (e) => {
                e.preventDefault();
                await api.patch(`/api/admin/members/${member._id}`, {
                  fullName: mRoot.querySelector('#em-full').value,
                  role: mRoot.querySelector('#em-role').value,
                  specialization: mRoot.querySelector('#em-spec').value,
                });
                showToast('Member updated.', 'success');
                closeModal();
                await refreshAndRenderTab('team');
              });
            },
          });
        })
      );
    }

    if (currentTab === 'timeline') {
      const startMs = new Date(h.startDate).getTime();
      const endMs = Math.max(new Date(h.endDate).getTime(), new Date(h.mainDeadline).getTime(), startMs + 86400000);
      const totalSpan = Math.max(endMs - startMs, 86400000);
      const toPct = (dateVal) => {
        const ms = new Date(dateVal).getTime();
        return Math.max(0, Math.min(100, ((ms - startMs) / totalSpan) * 100));
      };

      const todayPct = toPct(Date.now());
      const rows = [
        ...snapshot.projects.map((p) => ({
          kind: 'project',
          id: p._id,
          title: `Project: ${p.name}`,
          start: p.startDate || h.startDate,
          end: p.deadline,
          color: 'radial-gradient(circle at 15% 50%, #38bdf8, #2563eb 70%, #06b6d4)',
        })),
        ...snapshot.tasks.map((t) => ({
          kind: 'task',
          id: t._id,
          title: t.title,
          subtitle: t.projectName,
          start: t.startDate || h.startDate,
          end: t.deadline,
          color:
            t.status === 'completed'
              ? '#10b981'
              : t.priority === 'critical'
              ? '#ef4444'
              : t.priority === 'high'
              ? '#f59e0b'
              : '#2563eb',
        })),
      ];

      bodyEl.innerHTML = `
        <div class="section-header-row">
          <div>
            <h2 style="font-size:1.35rem;font-weight:800;">Development Timeline</h2>
            <p class="muted" style="font-size:0.86rem;">
              ${formatDate(h.startDate)} → ${formatDate(h.endDate)} · Main Deadline: <strong>${formatDate(h.mainDeadline)}</strong>
            </p>
          </div>
        </div>
        ${
          rows.length
            ? `<div class="timeline-wrap">
                <div class="timeline-grid">
                  <div class="timeline-row" style="background:var(--bg-subtle);">
                    <div class="timeline-label"><strong>Deliverable</strong></div>
                    <div class="timeline-track" style="display:flex;align-items:center;justify-content:space-between;font-size:0.75rem;color:var(--text-muted);">
                      <span>${formatShortDate(h.startDate)}</span>
                      <span>Today (${formatShortDate(new Date())})</span>
                      <span>${formatShortDate(endMs)}</span>
                    </div>
                  </div>
                  ${rows
                    .map((r) => {
                      const left = toPct(r.start);
                      const right = Math.max(left + 6, toPct(r.end));
                      const width = Math.min(100 - left, right - left);
                      return `
                      <div class="timeline-row">
                        <div class="timeline-label">
                          <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(r.title)}</div>
                          ${r.subtitle ? `<div class="subtle" style="font-size:0.72rem;">${escapeHtml(r.subtitle)}</div>` : ''}
                        </div>
                        <div class="timeline-track">
                          <div style="position:absolute;top:0;bottom:0;left:${todayPct}%;width:1px;background:rgba(34,211,238,0.45);"></div>
                          <div class="timeline-bar" style="left:${left}%;width:${width}%;background:${r.color};" ${
                        r.kind === 'task' ? `data-open-task="${escapeHtml(r.id)}"` : ''
                      }>
                            ${formatShortDate(r.end)}
                          </div>
                        </div>
                      </div>
                    `;
                    })
                    .join('')}
                </div>
              </div>`
            : `<div class="empty-state"><p class="muted">Add projects and tasks to view the schedule timeline.</p></div>`
        }
      `;
      bodyEl.querySelectorAll('[data-open-task]').forEach((el) =>
        el.addEventListener('click', () => openTaskById(el.dataset.openTask))
      );
    }

    if (currentTab === 'activity') {
      bodyEl.innerHTML = `
        <div class="section-header-row">
          <div>
            <h2 style="font-size:1.35rem;font-weight:800;">Development Activity Log</h2>
            <p class="muted" style="font-size:0.86rem;">Chronological audit trail of team and administrator actions.</p>
          </div>
        </div>
        <div class="panel-card">
          ${
            snapshot.activities.length
              ? `<div class="activity-rail">
                  ${snapshot.activities
                    .map(
                      (a) => `
                    <div class="activity-item">
                      <span class="activity-dot"></span>
                      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;">
                        <div>
                          <div style="font-size:0.9rem;">${escapeHtml(a.description)}</div>
                          <div class="subtle" style="font-size:0.75rem;margin-top:2px;">
                            Actor: ${escapeHtml(a.actorName)} · ${escapeHtml(a.action.replace(/_/g, ' '))}
                          </div>
                        </div>
                        <span class="mono subtle" style="font-size:0.75rem;">${escapeHtml(formatDateTime(a.timestamp))}</span>
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
              : `<p class="muted">No activity recorded yet.</p>`
          }
        </div>
      `;
    }

    if (currentTab === 'announcements') {
      bodyEl.innerHTML = `
        <div class="section-header-row">
          <div>
            <h2 style="font-size:1.35rem;font-weight:800;">Team Announcements</h2>
            <p class="muted" style="font-size:0.86rem;">Official broadcasts and submission checkpoints from the administrator.</p>
          </div>
          ${
            isAdmin
              ? `<button class="btn btn-primary btn-sm" id="btn-post-announcement">
                  <i data-lucide="megaphone" style="width:15px;height:15px;"></i> Post Announcement
                </button>`
              : ''
          }
        </div>

        ${
          snapshot.announcements.length
            ? `<div style="display:grid;gap:12px;">
                ${snapshot.announcements
                  .map(
                    (a) => `
                  <div class="surface-card" style="padding:18px 20px;">
                    <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;">
                      <div>
                        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                          ${a.isPinned ? '<span class="badge badge-accent">Pinned</span>' : ''}
                          ${
                            a.priority === 'urgent'
                              ? '<span class="badge badge-danger">Urgent</span>'
                              : a.priority === 'important'
                              ? '<span class="badge badge-warning">Important</span>'
                              : ''
                          }
                          <h3 style="font-size:1.05rem;">${escapeHtml(a.title)}</h3>
                        </div>
                        <p class="muted" style="font-size:0.9rem;white-space:pre-wrap;">${escapeHtml(a.message)}</p>
                        <div class="subtle" style="font-size:0.76rem;margin-top:10px;">
                          Posted by ${escapeHtml(a.createdBy)} · ${escapeHtml(formatDateTime(a.createdAt))}
                        </div>
                      </div>
                      ${
                        isAdmin
                          ? `<button class="btn btn-ghost btn-sm" data-del-ann="${escapeHtml(a._id)}" aria-label="Delete announcement">
                              <i data-lucide="trash-2" style="width:15px;height:15px;color:var(--status-danger-text);"></i>
                            </button>`
                          : ''
                      }
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>`
            : `<div class="empty-state">
                <div class="empty-icon"><i data-lucide="megaphone"></i></div>
                <h3>No announcements posted</h3>
                <p class="muted">Important hackathon updates will appear here.</p>
              </div>`
        }
      `;

      bodyEl.querySelector('#btn-post-announcement')?.addEventListener('click', () => {
        openModal({
          title: 'Post Hackathon Announcement',
          subtitle: `Sends a notification to all active members of ${h.name}.`,
          bodyHtml: `
            <form id="hf-ann-form" class="form-grid">
              <div class="field"><label class="field-label">Title</label><input id="ann-title" class="input" required placeholder="e.g. Final PPT Review at 6 PM" /></div>
              <div class="field"><label class="field-label">Message</label><textarea id="ann-msg" class="textarea" required placeholder="Provide details for the team…"></textarea></div>
              <div class="form-grid-2">
                <div class="field">
                  <label class="field-label">Priority</label>
                  <select id="ann-prio" class="select">
                    <option value="normal">Normal</option>
                    <option value="important">Important</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <label class="toggle-row" style="margin-top:24px;">
                  <span style="font-size:0.85rem;">Pin to Overview</span>
                  <span class="switch"><input type="checkbox" id="ann-pin" checked /><span class="switch-slider"></span></span>
                </label>
              </div>
            </form>
          `,
          footerHtml: `
            <button class="btn btn-ghost" id="ann-cancel">Cancel</button>
            <button type="submit" form="hf-ann-form" class="btn btn-primary">Publish</button>
          `,
          onMount: (mRoot) => {
            mRoot.querySelector('#ann-cancel').addEventListener('click', closeModal);
            mRoot.querySelector('#hf-ann-form').addEventListener('submit', async (e) => {
              e.preventDefault();
              try {
                await api.post(`/api/workspaces/${hackathonId}/announcements`, {
                  title: mRoot.querySelector('#ann-title').value,
                  message: mRoot.querySelector('#ann-msg').value,
                  priority: mRoot.querySelector('#ann-prio').value,
                  isPinned: mRoot.querySelector('#ann-pin').checked,
                });
                showToast('Announcement published and team notified.', 'success');
                closeModal();
                await refreshAndRenderTab('announcements');
              } catch (err) {
                showToast(err.message, 'error');
              }
            });
          },
        });
      });

      bodyEl.querySelectorAll('[data-del-ann]').forEach((btn) =>
        btn.addEventListener('click', async () => {
          await api.delete(`/api/workspaces/${hackathonId}/announcements/${btn.dataset.delAnn}`);
          showToast('Announcement deleted.', 'info');
          await refreshAndRenderTab('announcements');
        })
      );
    }

    if (currentTab === 'settings') {
      const notifEnabled = isBrowserNotifEnabled();
      bodyEl.innerHTML = `
        <div class="section-header-row">
          <div>
            <h2 style="font-size:1.35rem;font-weight:800;">Workspace Settings</h2>
            <p class="muted" style="font-size:0.86rem;">Notification preferences${isAdmin ? ' and hackathon configuration' : ''}.</p>
          </div>
        </div>

        <div class="dashboard-equal">
          <div class="panel-card">
            <div class="panel-title" style="margin-bottom:14px;"><i data-lucide="bell" style="width:17px;height:17px;"></i>Preferences & Appearance</div>
            <div style="display:grid;gap:12px;">
              <label class="toggle-row">
                <div>
                  <div style="font-weight:600;font-size:0.9rem;">Appearance Theme</div>
                  <div class="subtle" style="font-size:0.78rem;">Switch between Obsidian Dark and Porcelain Light themes.</div>
                </div>
                ${renderThemeToggleHtml()}
              </label>
              <label class="toggle-row">
                <div>
                  <div style="font-weight:600;font-size:0.9rem;">Browser Desktop/Mobile Alerts</div>
                  <div class="subtle" style="font-size:0.78rem;">Display live browser alerts when new assignments or deadlines arrive while HACKFORGE is open.</div>
                </div>
                <span class="switch">
                  <input type="checkbox" id="ws-browser-notif-toggle" ${notifEnabled ? 'checked' : ''} />
                  <span class="switch-slider"></span>
                </span>
              </label>
            </div>
          </div>

          ${
            isAdmin
              ? `<div class="panel-card">
                  <div class="panel-title" style="margin-bottom:14px;"><i data-lucide="sliders" style="width:17px;height:17px;"></i>Hackathon Details & Logo</div>
                  <form id="ws-hack-settings-form" class="form-grid">
                    <div class="form-grid-2">
                      <div class="field"><label class="field-label">Hackathon Name</label><input id="ws-h-name" class="input" value="${escapeHtml(h.name)}" required /></div>
                      <div class="field"><label class="field-label">Team Name</label><input id="ws-h-team" class="input" value="${escapeHtml(h.teamName)}" required /></div>
                    </div>
                    <div class="field"><label class="field-label">Idea Title</label><input id="ws-h-idea" class="input" value="${escapeHtml(h.ideaTitle)}" required /></div>
                    <div class="form-grid-2">
                      <div class="field"><label class="field-label">Main Deadline</label><input id="ws-h-dl" class="input" type="date" value="${toDateInputValue(h.mainDeadline)}" required /></div>
                      <div class="field">
                        <label class="field-label">Status</label>
                        <select id="ws-h-status" class="select">
                          <option value="planning" ${h.status === 'planning' ? 'selected' : ''}>Planning</option>
                          <option value="active" ${h.status === 'active' ? 'selected' : ''}>Active</option>
                          <option value="completed" ${h.status === 'completed' ? 'selected' : ''}>Completed</option>
                          <option value="archived" ${h.status === 'archived' ? 'selected' : ''}>Archived</option>
                        </select>
                      </div>
                    </div>
                    <label class="toggle-row">
                      <span style="font-size:0.86rem;">Show progress publicly on landing page</span>
                      <span class="switch"><input type="checkbox" id="ws-h-pub-prog" ${h.publicSettings?.showProgress !== false ? 'checked' : ''} /><span class="switch-slider"></span></span>
                    </label>
                    <div class="field">
                      <label class="field-label">Update Hackathon Logo (PNG, JPG, WEBP)</label>
                      <input type="file" id="ws-h-logo-file" accept="image/png,image/jpeg,image/webp" class="input" style="padding:8px;" />
                    </div>
                    <button type="submit" class="btn btn-primary btn-sm">Save Hackathon Settings</button>
                  </form>
                </div>`
              : ''
          }
        </div>
      `;

      bodyEl.querySelector('#ws-browser-notif-toggle')?.addEventListener('change', async (e) => {
        const res = await toggleBrowserNotifications(e.target.checked);
        e.target.checked = res;
      });

      bodyEl.querySelector('#ws-hack-settings-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await api.patch(`/api/admin/hackathons/${hackathonId}`, {
            name: bodyEl.querySelector('#ws-h-name').value.trim(),
            teamName: bodyEl.querySelector('#ws-h-team').value.trim(),
            ideaTitle: bodyEl.querySelector('#ws-h-idea').value.trim(),
            mainDeadline: bodyEl.querySelector('#ws-h-dl').value,
            status: bodyEl.querySelector('#ws-h-status').value,
            publicSettings: {
              ...h.publicSettings,
              showProgress: bodyEl.querySelector('#ws-h-pub-prog').checked,
            },
          });

          const fileInput = bodyEl.querySelector('#ws-h-logo-file');
          if (fileInput?.files?.[0]) {
            const fd = new FormData();
            fd.append('logo', fileInput.files[0]);
            await api.upload(`/api/admin/hackathons/${hackathonId}/logo`, fd, 'POST');
          }

          showToast('Hackathon settings updated.', 'success');
          await refreshAndRenderTab('settings');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
  };

  renderShell(activeTab);
}
