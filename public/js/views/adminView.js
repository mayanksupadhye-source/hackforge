import { api } from '../core/api.js';
import { openCommandPalette, setCommandPaletteProvider } from '../core/commandPalette.js';
import { navigate } from '../core/router.js';
import { animateCounters, animateStagger, bindLiveCountdowns } from '../core/motion.js';
import { bindThemeToggles, renderThemeToggleHtml } from '../core/theme.js';
import { renderTodoCommandWidget } from '../core/todoEngine.js';
import { bindNotificationBell, renderNotificationBellHtml } from '../core/notifications.js';
import {
  closeModal,
  copyToClipboard,
  deadlineBadge,
  escapeHtml,
  formatDate,
  formatDateTime,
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
  toDateInputValue,
} from '../core/ui.js';
import { openAdminProjectModal, openAdminTaskModal, openTaskModal } from './taskModals.js';

const ADMIN_TABS = [
  { id: 'command-center', label: 'Command Center', icon: 'radar' },
  { id: 'projects', label: 'Projects', icon: 'folder-kanban' },
  { id: 'pending-work', label: 'Tasks & Pending', icon: 'layers' },
  { id: 'deadlines', label: 'Deadline Monitor', icon: 'calendar-clock' },
  { id: 'workloads', label: 'Team Workloads', icon: 'gauge' },
  { id: 'hackathons', label: 'All Hackathons', icon: 'trophy' },
  { id: 'credentials', label: 'Credentials Vault', icon: 'key-round' },
  { id: 'create', label: 'Create Hackathon', icon: 'plus-circle' },
];

export async function renderAdminView(root, { tab = 'command-center', session, onSessionChange }) {
  if (!session?.isAdmin) {
    navigate('/admin/login', { replace: true });
    return;
  }

  let data;
  let credentials = [];
  const loadAdminData = async () => {
    const [cc, creds] = await Promise.all([
      api.get('/api/admin/command-center'),
      api.get('/api/admin/credentials'),
    ]);
    data = cc;
    credentials = creds;
  };

  try {
    await loadAdminData();
  } catch (err) {
    if (err.status === 401 || err.status === 403) {
      navigate('/admin/login', { replace: true });
      return;
    }
    showToast(err.message, 'error');
    return;
  }

  const activeTab = ADMIN_TABS.some((t) => t.id === tab) ? tab : 'command-center';
  let currentAdminTab = activeTab;
  let cleanupCountdowns = () => {};
  let pendingViewMode = 'todo'; // 'todo' | 'table'

  const pendingFilter = {
    hackathonId: '',
    projectName: '',
    memberId: '',
    priority: '',
    status: '',
    deadlineBucket: '',
    sortBy: 'urgency',
  };

  const openCrossHackathonTask = async (task) => {
    try {
      const ws = await api.get(`/api/workspaces/${task.hackathonId}/overview`);
      const fullTask = ws.tasks.find((t) => String(t._id) === String(task._id)) || task;
      openTaskModal({
        hackathonId: task.hackathonId,
        task: fullTask,
        projects: ws.projects,
        members: ws.members,
        allTasks: ws.tasks,
        isAdmin: true,
        onSaved: async () => {
          await loadAdminData();
          renderShell(currentAdminTab);
        },
      });
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const openNewTaskFromAdmin = (opts = {}) => {
    openAdminTaskModal({
      hackathons: data.hackathons,
      projects: data.projects || [],
      workloads: data.workloads || [],
      allTasks: data.allTasks || data.pendingWork || [],
      ...opts,
      onSaved: async () => {
        await loadAdminData();
        renderShell(currentAdminTab);
      },
    });
  };

  const openNewProjectFromAdmin = (defaultHackathonId = '') => {
    openAdminProjectModal({
      hackathons: data.hackathons,
      defaultHackathonId,
      onSaved: async () => {
        await loadAdminData();
        renderShell(currentAdminTab);
      },
    });
  };

  const renderShell = (currentTab) => {
    currentAdminTab = currentTab;
    const gs = data.globalStats;

    root.innerHTML = `
      <div class="shell-layout">
        <div class="sidebar-overlay" id="ad-sidebar-overlay"></div>

        <aside class="shell-sidebar" id="ad-sidebar">
          <div class="sidebar-brand">
            <a href="/" class="brand-lockup" data-ad-home>
              ${renderBrandLogo(32)}
              <span class="brand-name">HACKFORGE</span>
            </a>
            <span class="badge badge-accent" style="font-size:0.65rem;">ADMIN</span>
          </div>

          <div class="sidebar-context">
            <div class="avatar" style="width:38px;height:38px;">${escapeHtml(getInitials(session.admin?.displayName || 'AD'))}</div>
            <div style="min-width:0;flex:1;">
              <div style="font-weight:700;font-size:0.88rem;">${escapeHtml(session.admin?.displayName || 'Administrator')}</div>
              <div class="subtle" style="font-size:0.74rem;">Central Command OS</div>
            </div>
          </div>

          <nav class="sidebar-nav" aria-label="Administrator navigation">
            <div class="nav-section-label">Ecosystem Control</div>
            ${ADMIN_TABS.map((item) => {
              let badge = '';
              if (item.id === 'projects') badge = gs.totalProjects;
              if (item.id === 'pending-work') badge = gs.pendingTasks;
              if (item.id === 'deadlines') badge = gs.overdueTasks + (data.deadlineMonitor.dueToday?.length || 0);
              if (item.id === 'hackathons') badge = gs.totalHackathons;
              if (item.id === 'credentials') badge = credentials.length;
              return `
                <button class="nav-item ${currentTab === item.id ? 'active' : ''}" data-ad-tab="${item.id}">
                  <i data-lucide="${item.icon}" style="width:17px;height:17px;"></i>
                  <span>${item.label}</span>
                  ${badge !== '' ? `<span class="nav-badge">${badge}</span>` : ''}
                </button>
              `;
            }).join('')}
          </nav>

          <div class="sidebar-footer">
            <button class="btn btn-ghost btn-sm" id="ad-public-view" style="width:100%;justify-content:flex-start;">
              <i data-lucide="globe" style="width:14px;height:14px;"></i> Public Discovery
            </button>
            <button class="btn btn-secondary btn-sm" id="ad-logout" style="width:100%;">
              <i data-lucide="log-out" style="width:14px;height:14px;"></i> Lock Admin Vault
            </button>
          </div>
        </aside>

        <div class="shell-main">
          <header class="shell-topbar">
            <div class="topbar-left">
              <button class="btn btn-ghost btn-icon mobile-menu-btn" id="ad-mobile-menu" aria-label="Open menu">
                <i data-lucide="menu" style="width:20px;height:20px;"></i>
              </button>
              <strong class="topbar-title">${escapeHtml(
                ADMIN_TABS.find((t) => t.id === currentTab)?.label || 'Command Center'
              )}</strong>
            </div>

            <div class="topbar-right">
              <button class="btn btn-ghost btn-sm mono topbar-icon-collapse" id="ad-cmd-btn" title="Command Palette (Ctrl+K)" aria-label="Command Palette" style="border:1px solid var(--border-subtle);font-size:0.76rem;">
                <i data-lucide="search" style="width:14px;height:14px;"></i>
                <span class="topbar-btn-label">⌘K</span>
              </button>
              <button class="btn btn-secondary btn-sm topbar-icon-collapse" id="ad-top-add-task" aria-label="Add Task">
                <i data-lucide="check-square" style="width:14px;height:14px;"></i>
                <span class="topbar-btn-label">Add Task</span>
              </button>
              <button class="btn btn-secondary btn-sm topbar-icon-collapse nav-hide-sm" id="ad-run-sweep" title="Check approaching & overdue deadlines" aria-label="Check Deadlines">
                <i data-lucide="bell-ring" style="width:14px;height:14px;"></i>
                <span class="topbar-btn-label">Deadlines</span>
              </button>
              <button class="btn btn-primary btn-sm topbar-icon-collapse" id="ad-top-create" aria-label="New Hackathon">
                <i data-lucide="plus" style="width:15px;height:15px;"></i>
                <span class="topbar-btn-label">New Hackathon</span>
              </button>
              ${renderThemeToggleHtml({ compact: true })}
              ${renderNotificationBellHtml()}
            </div>
          </header>

          <main class="shell-content view-animate" id="ad-tab-body"></main>
        </div>

        <nav class="mobile-bottom-nav" aria-label="Admin quick navigation">
          ${[
            { id: 'command-center', label: 'Center', icon: 'radar' },
            { id: 'projects', label: 'Projects', icon: 'folder-kanban' },
            { id: 'pending-work', label: 'Tasks', icon: 'layers' },
            { id: 'workloads', label: 'Team', icon: 'gauge' },
            { id: 'hackathons', label: 'Events', icon: 'trophy' },
          ]
            .map(
              (m) => `
            <button class="mobile-bottom-btn ${currentTab === m.id ? 'active' : ''}" data-ad-tab="${m.id}">
              <i data-lucide="${m.icon}" style="width:18px;height:18px;"></i>
              <span>${m.label}</span>
            </button>
          `
            )
            .join('')}
        </nav>
      </div>
    `;

    const sidebar = document.getElementById('ad-sidebar');
    const overlay = document.getElementById('ad-sidebar-overlay');
    const toggleDrawer = (open) => {
      sidebar.classList.toggle('open', open);
      overlay.classList.toggle('open', open);
    };

    document.getElementById('ad-mobile-menu')?.addEventListener('click', () => toggleDrawer(true));
    overlay?.addEventListener('click', () => toggleDrawer(false));

    root.querySelectorAll('[data-ad-tab]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const next = btn.dataset.adTab;
        toggleDrawer(false);
        window.history.pushState({}, '', `/admin/${next}`);
        renderShell(next);
      })
    );

    root.querySelector('[data-ad-home]')?.addEventListener('click', (e) => {
      e.preventDefault();
      navigate('/');
    });
    root.querySelector('#ad-public-view')?.addEventListener('click', () => navigate('/'));
    root.querySelector('#ad-cmd-btn')?.addEventListener('click', openCommandPalette);
    setCommandPaletteProvider(() => [
      ...ADMIN_TABS.map((item) => ({
        label: `Admin: ${item.label}`,
        group: 'Command Center',
        icon: item.icon,
        run: () => renderShell(item.id),
      })),
      ...data.hackathons.map((h) => ({
        label: `Open Workspace: ${h.name}`,
        group: 'Hackathon',
        icon: 'external-link',
        run: () => navigate(`/h/${h.slug}/overview`),
      })),
      ...data.pendingWork.slice(0, 20).map((t) => ({
        label: `${t.title} (${t.hackathonName})`,
        group: 'Pending Task',
        icon: 'layers',
        run: () => openCrossHackathonTask(t),
      })),
    ]);

    root.querySelector('#ad-top-add-task')?.addEventListener('click', () => openNewTaskFromAdmin());
    root.querySelector('#ad-top-create')?.addEventListener('click', () => {
      window.history.pushState({}, '', '/admin/create');
      renderShell('create');
    });

    root.querySelector('#ad-run-sweep')?.addEventListener('click', async () => {
      try {
        const res = await api.post('/api/admin/deadline-sweep', {});
        showToast(
          `Checked ${res.checkedTasks} tasks · ${res.notificationsCreated} reminder notification(s) processed.`,
          'success'
        );
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    root.querySelector('#ad-logout')?.addEventListener('click', async () => {
      await api.post('/api/auth/admin/logout');
      showToast('Administrator session locked.', 'info');
      await onSessionChange();
      navigate('/admin/login', { replace: true });
    });

    bindNotificationBell((notif) => {
      if (notif.hackathonSlug) {
        navigate(`/h/${notif.hackathonSlug}/overview`);
      }
    });

    const bodyEl = document.getElementById('ad-tab-body');
    cleanupCountdowns();
    renderTabBody(currentTab, bodyEl);
    renderIcons();
    bindThemeToggles(root);
    cleanupCountdowns = bindLiveCountdowns(bodyEl);
    animateCounters(bodyEl);
    animateStagger(bodyEl, '.stagger-target');
  };

  const renderTabBody = (currentTab, bodyEl) => {
    const gs = data.globalStats;

    if (currentTab === 'command-center') {
      bodyEl.innerHTML = `
        <div class="section-header-row" style="margin-bottom:18px;">
          <div>
            <h2 style="font-size:1.35rem;font-weight:800;">Global Command Overview</h2>
            <p class="muted" style="font-size:0.86rem;">Manage hackathons, projects, and assign tasks to any member from one place.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" id="cc-new-project">
              <i data-lucide="folder-plus" style="width:15px;height:15px;"></i> New Project
            </button>
            <button class="btn btn-primary btn-sm" id="cc-new-task">
              <i data-lucide="plus-circle" style="width:15px;height:15px;"></i> Add Task
            </button>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-card spotlight-card stagger-target"><div class="kpi-top"><span>Total Hackathons</span><i data-lucide="trophy" style="width:15px;height:15px;color:var(--accent-primary-bright);"></i></div><div class="kpi-value" data-count-to="${gs.totalHackathons}">${gs.totalHackathons}</div><div class="subtle" style="font-size:0.75rem;">${gs.activeHackathons} active · ${gs.completedHackathons} completed</div></div>
          <div class="kpi-card spotlight-card stagger-target"><div class="kpi-top"><span>Active Members</span><i data-lucide="users" style="width:15px;height:15px;color:var(--accent-secondary);"></i></div><div class="kpi-value" data-count-to="${gs.totalMembers}">${gs.totalMembers}</div><div class="subtle" style="font-size:0.75rem;">${gs.activeWorkingMembers} working right now</div></div>
          <div class="kpi-card spotlight-card stagger-target" style="cursor:pointer;" data-jump-ad="projects"><div class="kpi-top"><span>Projects</span><i data-lucide="folder-kanban" style="width:15px;height:15px;color:var(--accent-primary-bright);"></i></div><div class="kpi-value" data-count-to="${gs.totalProjects}">${gs.totalProjects}</div><div class="subtle" style="font-size:0.75rem;">${gs.totalTasks} total tasks</div></div>
          <div class="kpi-card spotlight-card stagger-target"><div class="kpi-top"><span>Pending Tasks</span><i data-lucide="clock" style="width:15px;height:15px;color:var(--status-warning);"></i></div><div class="kpi-value" data-count-to="${gs.pendingTasks}">${gs.pendingTasks}</div><div class="subtle" style="font-size:0.75rem;">${gs.inProgressTasks} in progress · ${gs.dueThisWeek} due this week</div></div>
          <div class="kpi-card spotlight-card stagger-target"><div class="kpi-top"><span>Completed</span><i data-lucide="check-circle-2" style="width:15px;height:15px;color:var(--status-success);"></i></div><div class="kpi-value" style="color:var(--status-success);" data-count-to="${gs.completedTasks}">${gs.completedTasks}</div><div class="subtle" style="font-size:0.75rem;">${gs.totalTasks ? Math.round((gs.completedTasks / gs.totalTasks) * 100) : 0}% global rate</div></div>
          <div class="kpi-card spotlight-card stagger-target"><div class="kpi-top"><span>Overdue & Blocked</span><i data-lucide="alert-octagon" style="width:15px;height:15px;color:var(--status-danger);"></i></div><div class="kpi-value" style="color:${gs.overdueTasks ? 'var(--status-danger)' : 'inherit'};" data-count-to="${gs.overdueTasks}">${gs.overdueTasks}</div><div class="subtle" style="font-size:0.75rem;">${gs.blockedTasks} blocked · ${gs.criticalTasks} critical</div></div>
        </div>

        <div id="ad-cc-todo-root" class="stagger-target"></div>

        <div class="dashboard-2col">
          <div class="panel-card stagger-target">
            <div class="panel-header">
              <div class="panel-title"><i data-lucide="zap" style="width:17px;height:17px;color:var(--accent-secondary);"></i>Recommended Next Actions</div>
              <button class="btn btn-ghost btn-sm" data-jump-ad="pending-work">View all pending</button>
            </div>
            ${
              data.recommendedActions.length
                ? `<div style="display:flex;flex-direction:column;gap:10px;">
                    ${data.recommendedActions
                      .slice(0, 6)
                      .map(
                        (t) => `
                      <div class="surface-card spotlight-card" style="padding:13px 15px;cursor:pointer;" data-open-cc-task="${escapeHtml(t._id)}">
                        <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;">
                          <div>
                            <div style="font-weight:600;font-size:0.92rem;">${escapeHtml(t.title)}</div>
                            <div class="subtle" style="font-size:0.77rem;margin-top:2px;">
                              ${escapeHtml(t.hackathonName)} → ${escapeHtml(t.projectName)} · ${escapeHtml(
                          (t.assigneeDetails || []).map((a) => a.fullName || a.firstName).join(', ') || 'Unassigned'
                        )} · ${t.estimatedHours}h
                            </div>
                          </div>
                          <span class="badge badge-accent mono" style="font-size:0.72rem;">Score ${t.intelligence?.urgencyScore || 0}</span>
                        </div>
                        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;align-items:center;">
                          ${priorityBadge(t.priority)}
                          ${deadlineBadge(t.deadlineMeta)}
                          <span class="muted" style="font-size:0.76rem;">${escapeHtml(t.intelligence?.primaryReason || '')}</span>
                        </div>
                      </div>
                    `
                      )
                      .join('')}
                  </div>`
                : `<div class="empty-state" style="padding:28px;"><p class="muted">No pending tasks across your hackathons.</p></div>`
            }
          </div>

          <div class="panel-card stagger-target">
            <div class="panel-header">
              <div class="panel-title"><i data-lucide="alert-triangle" style="width:17px;height:17px;color:var(--status-danger);"></i>Needs Your Attention</div>
              <span class="badge badge-neutral">${data.attentionAlerts.length} alerts</span>
            </div>
            ${
              data.attentionAlerts.length
                ? `<div style="display:flex;flex-direction:column;gap:9px;max-height:420px;overflow-y:auto;">
                    ${data.attentionAlerts
                      .map((al) => {
                        const cls =
                          al.severity === 'critical'
                            ? 'badge-danger'
                            : al.severity === 'warning'
                            ? 'badge-warning'
                            : 'badge-cyan';
                        return `
                        <div class="surface-card" style="padding:12px 14px;cursor:pointer;display:flex;gap:10px;align-items:flex-start;" data-alert-hack="${escapeHtml(al.hackathonId)}" data-alert-type="${escapeHtml(al.entityType)}" data-alert-id="${escapeHtml(al.entityId)}">
                          <span class="badge ${cls}" style="margin-top:2px;">${escapeHtml(al.severity)}</span>
                          <div>
                            <div style="font-weight:600;font-size:0.86rem;">${escapeHtml(al.title)}</div>
                            <div class="subtle" style="font-size:0.76rem;margin-top:2px;">${escapeHtml(al.message)}</div>
                          </div>
                        </div>
                      `;
                      })
                      .join('')}
                  </div>`
                : `<div class="empty-state" style="padding:28px;"><p class="muted">All hackathons are healthy — no urgent alerts.</p></div>`
            }
          </div>
        </div>

        <div class="panel-card stagger-target">
          <div class="panel-header">
            <div class="panel-title"><i data-lucide="bar-chart-3" style="width:17px;height:17px;color:var(--accent-primary-bright);"></i>Cross-Hackathon Health & Comparison</div>
            <button class="btn btn-ghost btn-sm" data-jump-ad="hackathons">Manage all</button>
          </div>
          ${
            data.hackathons.length
              ? `<div class="table-wrap">
                  <table class="data-table mobile-cards">
                    <thead>
                      <tr>
                        <th>Hackathon</th>
                        <th>Health</th>
                        <th>Completion</th>
                        <th>Tasks (Done / Pend / Overdue)</th>
                        <th>Members</th>
                        <th>Main Deadline</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      ${data.hackathons
                        .map(
                          (h) => `
                        <tr>
                          <td data-label="Hackathon">
                            <div style="display:flex;align-items:center;gap:10px;">
                              ${renderHackathonLogo(h, 36)}
                              <div>
                                <div style="font-weight:700;">${escapeHtml(h.name)}</div>
                                <div class="subtle" style="font-size:0.74rem;">${escapeHtml(h.teamName)} · ${escapeHtml(h.college)}</div>
                              </div>
                            </div>
                          </td>
                          <td data-label="Health">${healthBadge(h.health)}</td>
                          <td data-label="Completion" style="min-width:140px;">
                            <div style="display:flex;align-items:center;gap:8px;">
                              <div class="progress-track"><div class="progress-fill" style="width:${h.stats.completionPercentage}%;"></div></div>
                              <span class="mono" style="font-size:0.78rem;">${h.stats.completionPercentage}%</span>
                            </div>
                          </td>
                          <td data-label="Tasks" class="mono" style="font-size:0.82rem;">
                            <span style="color:var(--status-success);">${h.stats.completedTasks}</span> /
                            <span>${h.stats.pendingTasks}</span> /
                            <span style="color:${h.stats.overdueTasks ? 'var(--status-danger)' : 'inherit'};">${h.stats.overdueTasks}</span>
                          </td>
                          <td data-label="Members" class="mono">${h.memberCount}</td>
                          <td data-label="Deadline">${deadlineBadge(h.deadlineMeta)}</td>
                          <td data-label="">
                            <button class="btn btn-secondary btn-sm" data-open-ws="${escapeHtml(h.slug)}">Open Workspace</button>
                          </td>
                        </tr>
                      `
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>`
              : `<div class="empty-state"><p class="muted">Create your first hackathon to see ecosystem comparisons.</p></div>`
          }
        </div>
      `;

      bodyEl.querySelector('#cc-new-task')?.addEventListener('click', () => openNewTaskFromAdmin());
      bodyEl.querySelector('#cc-new-project')?.addEventListener('click', () => openNewProjectFromAdmin());
      bodyEl.querySelectorAll('[data-jump-ad]').forEach((b) =>
        b.addEventListener('click', () => renderShell(b.dataset.jumpAd))
      );
      bodyEl.querySelectorAll('[data-open-ws]').forEach((b) =>
        b.addEventListener('click', () => navigate(`/h/${b.dataset.openWs}/overview`))
      );
      bodyEl.querySelectorAll('[data-hack-add-task]').forEach((b) =>
        b.addEventListener('click', () =>
          openNewTaskFromAdmin({ defaultHackathonId: b.dataset.hackAddTask })
        )
      );
      bodyEl.querySelectorAll('[data-hack-add-proj]').forEach((b) =>
        b.addEventListener('click', () =>
          openNewProjectFromAdmin(b.dataset.hackAddProj)
        )
      );
      bodyEl.querySelectorAll('[data-open-cc-task]').forEach((el) =>
        el.addEventListener('click', () => {
          const task = data.pendingWork.find((t) => String(t._id) === el.dataset.openCcTask);
          if (task) openCrossHackathonTask(task);
        })
      );
      bodyEl.querySelectorAll('[data-alert-hack]').forEach((el) =>
        el.addEventListener('click', () => {
          const type = el.dataset.alertType;
          const id = el.dataset.alertId;
          const hack = data.hackathons.find((h) => String(h._id) === el.dataset.alertHack);
          if (type === 'task') {
            const task = data.pendingWork.find((t) => String(t._id) === id);
            if (task) return openCrossHackathonTask(task);
          }
          if (hack) navigate(`/h/${hack.slug}/overview`);
        })
      );

      renderTodoCommandWidget(document.getElementById('ad-cc-todo-root'), {
        isAdmin: true,
        hackathons: data.hackathons,
        projects: data.projects || [],
        members: data.workloads || [],
        tasks: data.allTasks || data.pendingWork || [],
        canQuickAdd: data.hackathons.some((h) => h.status !== 'archived'),
        title: 'Global To-Do & Multi-Task Sprint Forge',
        subtitle: 'Create 1 or 20 tasks across any hackathon, set per-task day targets (Today / 1d / 3d / Optional), and brief every person on their role.',
        onOpenTask: (t) => openCrossHackathonTask(t),
        onRefresh: async () => {
          await loadAdminData();
          renderShell('command-center');
        },
      });
    }

    if (currentTab === 'projects') {
      const adminProjects = data.projects || [];
      bodyEl.innerHTML = `
        <div class="section-header-row">
          <div>
            <h2 style="font-size:1.35rem;font-weight:800;">All Projects (${adminProjects.length})</h2>
            <p class="muted" style="font-size:0.86rem;">Projects across every hackathon. Add tasks directly to any project.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" id="adm-proj-add-task">
              <i data-lucide="plus" style="width:15px;height:15px;"></i> Add Task
            </button>
            <button class="btn btn-primary btn-sm" id="adm-proj-create">
              <i data-lucide="folder-plus" style="width:15px;height:15px;"></i> New Project
            </button>
          </div>
        </div>

        ${
          adminProjects.length
            ? `<div class="hackathon-grid">
                ${adminProjects
                  .map(
                    (p, idx) => `
                  <div class="surface-card spotlight-card stagger-target" style="padding:20px;display:flex;flex-direction:column;gap:14px;--stagger-i:${idx};">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
                      <div style="display:flex;align-items:center;gap:12px;min-width:0;">
                        ${renderHackathonLogo({ name: p.name, logoUrl: p.logoUrl || p.hackathonLogoUrl }, 46, true)}
                        <div style="min-width:0;">
                          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                            <span class="badge badge-accent">${escapeHtml(p.hackathonName)}</span>
                            <span class="badge badge-cyan">${escapeHtml(p.category || 'Project')}</span>
                          </div>
                          <h3 style="font-size:1.15rem;font-weight:700;">${escapeHtml(p.name)}</h3>
                        </div>
                      </div>
                      ${renderRingGauge(p.progress?.completionPercentage || 0, 48, 4)}
                    </div>
                    <p class="muted" style="font-size:0.85rem;line-height:1.5;">${escapeHtml(p.description || 'Core project workspace ready for task assignment.')}</p>
                    <div>
                      <div style="display:flex;justify-content:space-between;font-size:0.75rem;margin-bottom:5px;">
                        <span class="subtle">${p.progress?.completedTasks || 0}/${p.progress?.totalTasks || 0} tasks done</span>
                        <span class="mono">${p.progress?.weightedProgressPercentage || 0}% effort</span>
                      </div>
                      <div class="progress-track"><div class="progress-fill" style="width:${p.progress?.completionPercentage || 0}%;"></div></div>
                    </div>
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:10px;border-top:1px solid var(--border-subtle);margin-top:auto;">
                      ${deadlineBadge(p.deadlineMeta)}
                      <div style="display:flex;gap:6px;">
                        <button class="btn btn-primary btn-sm" data-proj-add-task="${escapeHtml(p._id)}" data-proj-hack="${escapeHtml(p.hackathonId)}">
                          <i data-lucide="plus" style="width:14px;height:14px;"></i> Add Task
                        </button>
                        <button class="btn btn-secondary btn-sm" data-open-ws="${escapeHtml(p.hackathonSlug)}">Workspace</button>
                      </div>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>`
            : `<div class="empty-state">
                <div class="empty-icon"><i data-lucide="folder-kanban"></i></div>
                <h3>No projects yet</h3>
                <p class="muted">Create your first project inside any hackathon to organize tasks and deadlines.</p>
                <button class="btn btn-primary btn-sm" id="adm-proj-empty-create">Create Project</button>
              </div>`
        }
      `;

      bodyEl.querySelector('#adm-proj-create')?.addEventListener('click', () => openNewProjectFromAdmin());
      bodyEl.querySelector('#adm-proj-empty-create')?.addEventListener('click', () => openNewProjectFromAdmin());
      bodyEl.querySelector('#adm-proj-add-task')?.addEventListener('click', () => openNewTaskFromAdmin());
      bodyEl.querySelectorAll('[data-proj-add-task]').forEach((btn) =>
        btn.addEventListener('click', () =>
          openNewTaskFromAdmin({
            defaultHackathonId: btn.dataset.projHack,
            defaultProjectId: btn.dataset.projAddTask,
          })
        )
      );
      bodyEl.querySelectorAll('[data-open-ws]').forEach((b) =>
        b.addEventListener('click', () => navigate(`/h/${b.dataset.openWs}/projects`))
      );
    }

    if (currentTab === 'pending-work') {
      const renderPendingTable = () => {
        let items = [...data.pendingWork];
        if (pendingFilter.hackathonId) {
          items = items.filter((t) => String(t.hackathonId) === pendingFilter.hackathonId);
        }
        if (pendingFilter.projectName) {
          items = items.filter((t) => t.projectName === pendingFilter.projectName);
        }
        if (pendingFilter.memberId) {
          items = items.filter((t) =>
            (t.assignees || []).some((a) => String(a) === pendingFilter.memberId)
          );
        }
        if (pendingFilter.priority) {
          items = items.filter((t) => t.priority === pendingFilter.priority);
        }
        if (pendingFilter.status) {
          items = items.filter((t) => t.status === pendingFilter.status);
        }
        if (pendingFilter.deadlineBucket === 'overdue') {
          items = items.filter((t) => t.deadlineMeta?.isOverdue);
        } else if (pendingFilter.deadlineBucket === 'today') {
          items = items.filter((t) => t.deadlineMeta?.isDueToday);
        } else if (pendingFilter.deadlineBucket === 'week') {
          items = items.filter((t) => t.deadlineMeta?.isDueWithin7Days);
        }

        if (pendingFilter.sortBy === 'urgency') {
          items.sort((a, b) => (b.intelligence?.urgencyScore || 0) - (a.intelligence?.urgencyScore || 0));
        } else if (pendingFilter.sortBy === 'deadline') {
          items.sort((a, b) => {
            const da = a.deadline ? new Date(a.deadline).getTime() : Number.MAX_SAFE_INTEGER;
            const db = b.deadline ? new Date(b.deadline).getTime() : Number.MAX_SAFE_INTEGER;
            return da - db;
          });
        } else if (pendingFilter.sortBy === 'overdue_first') {
          items.sort((a, b) => {
            if (a.deadlineMeta?.isOverdue !== b.deadlineMeta?.isOverdue) {
              return a.deadlineMeta?.isOverdue ? -1 : 1;
            }
            const da = a.deadline ? new Date(a.deadline).getTime() : Number.MAX_SAFE_INTEGER;
            const db = b.deadline ? new Date(b.deadline).getTime() : Number.MAX_SAFE_INTEGER;
            return da - db;
          });
        } else if (pendingFilter.sortBy === 'priority') {
          const order = { critical: 0, high: 1, medium: 2, low: 3 };
          items.sort((a, b) => (order[a.priority] ?? 9) - (order[b.priority] ?? 9));
        } else if (pendingFilter.sortBy === 'updated') {
          items.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
        }

        const wrap = document.getElementById('ad-pending-table-wrap');
        if (!wrap) return;
        if (pendingViewMode === 'todo') {
          renderTodoCommandWidget(wrap, {
            isAdmin: true,
            hackathons: data.hackathons,
            projects: data.projects || [],
            members: data.workloads || [],
            tasks: items,
            canQuickAdd: data.hackathons.some((h) => h.status !== 'archived'),
            defaultHackathonId: pendingFilter.hackathonId,
            title: 'Cross-Hackathon Sprint To-Do Queue',
            subtitle: 'Tick tasks complete, add single tasks with exact day targets, or batch-assign sprint lists.',
            onOpenTask: (t) => openCrossHackathonTask(t),
            onRefresh: async () => {
              await loadAdminData();
              renderShell('pending-work');
            },
          });
          return;
        }

        if (!items.length) {
          wrap.innerHTML = `<div class="empty-state"><p class="muted">No pending tasks match these filters.</p></div>`;
          return;
        }

        wrap.innerHTML = `
          <div class="table-wrap">
            <table class="data-table mobile-cards">
              <thead>
                <tr>
                  <th>Hackathon / Project</th>
                  <th>Task</th>
                  <th>Assigned To</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Deadline</th>
                  <th>Why Highlighted</th>
                </tr>
              </thead>
              <tbody>
                ${items
                  .map(
                    (t) => `
                  <tr style="cursor:pointer;" data-pw-task="${escapeHtml(t._id)}">
                    <td data-label="Hackathon">
                      <div style="font-weight:700;">${escapeHtml(t.hackathonName)}</div>
                      <div class="subtle" style="font-size:0.75rem;">${escapeHtml(t.projectName)}</div>
                    </td>
                    <td data-label="Task"><strong>${escapeHtml(t.title)}</strong></td>
                    <td data-label="Assigned">${escapeHtml((t.assigneeDetails || []).map((a) => a.fullName || a.firstName).join(', ') || 'Unassigned')}</td>
                    <td data-label="Priority">${priorityBadge(t.priority)}</td>
                    <td data-label="Status">${statusBadge(t.status)}</td>
                    <td data-label="Deadline">${deadlineBadge(t.deadlineMeta)}</td>
                    <td data-label="Reason" class="muted" style="font-size:0.78rem;">${escapeHtml(t.intelligence?.primaryReason || '')}</td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `;
        wrap.querySelectorAll('[data-pw-task]').forEach((row) =>
          row.addEventListener('click', () => {
            const task = data.pendingWork.find((x) => String(x._id) === row.dataset.pwTask);
            if (task) openCrossHackathonTask(task);
          })
        );
        renderIcons();
      };

      const projectNames = [...new Set(data.pendingWork.map((t) => t.projectName))].sort();

      bodyEl.innerHTML = `
        <div class="section-header-row">
          <div>
            <h2 style="font-size:1.35rem;font-weight:800;">Tasks & Pending Across Hackathons (${data.pendingWork.length})</h2>
            <p class="muted" style="font-size:0.86rem;">Manage deliverables across every hackathon in interactive To-Do or Table mode.</p>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <div class="segmented">
              <button type="button" class="segmented-btn ${pendingViewMode === 'todo' ? 'active' : ''}" data-pw-mode="todo">
                <i data-lucide="list-checks" style="width:14px;height:14px;"></i> To-Do
              </button>
              <button type="button" class="segmented-btn ${pendingViewMode === 'table' ? 'active' : ''}" data-pw-mode="table">
                <i data-lucide="table" style="width:14px;height:14px;"></i> Table
              </button>
            </div>
            <button class="btn btn-primary btn-sm" id="pw-add-task-btn">
              <i data-lucide="plus" style="width:15px;height:15px;"></i> Full Modal
            </button>
          </div>
        </div>

        <div class="toolbar">
          <select id="pw-hack" class="select">
            <option value="">All Hackathons</option>
            ${data.hackathons.map((h) => `<option value="${escapeHtml(h._id)}">${escapeHtml(h.name)}</option>`).join('')}
          </select>
          <select id="pw-proj" class="select">
            <option value="">All Projects</option>
            ${projectNames.map((pn) => `<option value="${escapeHtml(pn)}">${escapeHtml(pn)}</option>`).join('')}
          </select>
          <select id="pw-member" class="select">
            <option value="">All Members</option>
            ${data.workloads
              .map((w) => `<option value="${escapeHtml(w.memberId)}">${escapeHtml(w.fullName || w.firstName)} (${escapeHtml(w.hackathonName)})</option>`)
              .join('')}
          </select>
          <select id="pw-prio" class="select">
            <option value="">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <select id="pw-status" class="select">
            <option value="">All Statuses</option>
            <option value="backlog">Backlog</option>
            <option value="not_started">Not Started</option>
            <option value="in_progress">In Progress</option>
            <option value="under_review">Under Review</option>
            <option value="blocked">Blocked</option>
          </select>
          <select id="pw-dl" class="select">
            <option value="">Any Deadline</option>
            <option value="overdue">Overdue</option>
            <option value="today">Due Today</option>
            <option value="week">Within 7 Days</option>
          </select>
          <select id="pw-sort" class="select">
            <option value="urgency">Sort: Most Urgent</option>
            <option value="deadline">Sort: Nearest Deadline</option>
            <option value="overdue_first">Sort: Overdue First</option>
            <option value="priority">Sort: Highest Priority</option>
            <option value="updated">Sort: Recently Updated</option>
          </select>
        </div>

        <div id="ad-pending-table-wrap"></div>
      `;

      bodyEl.querySelectorAll('[data-pw-mode]').forEach((btn) =>
        btn.addEventListener('click', () => {
          pendingViewMode = btn.dataset.pwMode;
          bodyEl.querySelectorAll('[data-pw-mode]').forEach((b) => b.classList.toggle('active', b === btn));
          renderPendingTable();
        })
      );
      bodyEl.querySelector('#pw-add-task-btn')?.addEventListener('click', () => openNewTaskFromAdmin());
      bodyEl.querySelector('#pw-hack').addEventListener('change', (e) => {
        pendingFilter.hackathonId = e.target.value;
        renderPendingTable();
      });
      bodyEl.querySelector('#pw-proj').addEventListener('change', (e) => {
        pendingFilter.projectName = e.target.value;
        renderPendingTable();
      });
      bodyEl.querySelector('#pw-member').addEventListener('change', (e) => {
        pendingFilter.memberId = e.target.value;
        renderPendingTable();
      });
      bodyEl.querySelector('#pw-prio').addEventListener('change', (e) => {
        pendingFilter.priority = e.target.value;
        renderPendingTable();
      });
      bodyEl.querySelector('#pw-status').addEventListener('change', (e) => {
        pendingFilter.status = e.target.value;
        renderPendingTable();
      });
      bodyEl.querySelector('#pw-dl').addEventListener('change', (e) => {
        pendingFilter.deadlineBucket = e.target.value;
        renderPendingTable();
      });
      bodyEl.querySelector('#pw-sort').addEventListener('change', (e) => {
        pendingFilter.sortBy = e.target.value;
        renderPendingTable();
      });

      renderPendingTable();
    }

    if (currentTab === 'deadlines') {
      const dm = data.deadlineMonitor;
      const renderBucket = (title, tasks, badgeCls) => `
        <div class="panel-card stagger-target">
          <div class="panel-header">
            <div class="panel-title">${escapeHtml(title)}</div>
            <span class="badge ${badgeCls}">${tasks.length}</span>
          </div>
          ${
            tasks.length
              ? `<div style="display:flex;flex-direction:column;gap:8px;">
                  ${tasks
                    .map(
                      (t) => `
                    <div class="surface-card" style="padding:11px 13px;cursor:pointer;display:flex;justify-content:space-between;gap:10px;align-items:center;" data-dl-task="${escapeHtml(t._id)}">
                      <div style="min-width:0;">
                        <div style="font-weight:600;font-size:0.88rem;">${escapeHtml(t.title)}</div>
                        <div class="subtle" style="font-size:0.75rem;">${escapeHtml(t.hackathonName)} · ${escapeHtml(t.projectName)} · ${formatShortDate(t.deadline)}</div>
                      </div>
                      ${deadlineBadge(t.deadlineMeta)}
                    </div>
                  `
                    )
                    .join('')}
                </div>`
              : `<p class="subtle" style="font-size:0.84rem;">No tasks in this window.</p>`
          }
        </div>
      `;

      bodyEl.innerHTML = `
        <div class="section-header-row">
          <div>
            <h2 style="font-size:1.35rem;font-weight:800;">Global Deadline Monitoring</h2>
            <p class="muted" style="font-size:0.86rem;">Real-time urgency tracking across every hackathon and deliverable.</p>
          </div>
        </div>
        <div class="dashboard-equal">
          ${renderBucket('Overdue Tasks', dm.overdue, 'badge-danger')}
          ${renderBucket('Due Today', dm.dueToday, 'badge-warning')}
          ${renderBucket('Due Tomorrow', dm.dueTomorrow, 'badge-cyan')}
          ${renderBucket('Due Within 3 Days', dm.dueIn3Days, 'badge-accent')}
          ${renderBucket('Due Within 7 Days', dm.dueIn7Days, 'badge-neutral')}
          <div class="panel-card stagger-target">
            <div class="panel-header">
              <div class="panel-title">Upcoming Hackathon Deadlines</div>
              <span class="badge badge-accent">${dm.upcomingHackathonDeadlines.length}</span>
            </div>
            ${
              dm.upcomingHackathonDeadlines.length
                ? `<div style="display:flex;flex-direction:column;gap:8px;">
                    ${dm.upcomingHackathonDeadlines
                      .map(
                        (hd) => `
                      <div class="surface-card" style="padding:11px 13px;display:flex;justify-content:space-between;align-items:center;cursor:pointer;" data-open-ws="${escapeHtml(hd.slug)}">
                        <div>
                          <div style="font-weight:700;font-size:0.9rem;">${escapeHtml(hd.name)}</div>
                          <div class="subtle" style="font-size:0.75rem;">Team ${escapeHtml(hd.teamName)} · ${formatDate(hd.mainDeadline)}</div>
                        </div>
                        ${deadlineBadge(hd.deadlineMeta)}
                      </div>
                    `
                      )
                      .join('')}
                  </div>`
                : `<p class="subtle" style="font-size:0.84rem;">No active hackathon deadlines.</p>`
            }
          </div>
        </div>
      `;

      bodyEl.querySelectorAll('[data-dl-task]').forEach((el) =>
        el.addEventListener('click', () => {
          const task = data.pendingWork.find((t) => String(t._id) === el.dataset.dlTask);
          if (task) openCrossHackathonTask(task);
        })
      );
      bodyEl.querySelectorAll('[data-open-ws]').forEach((el) =>
        el.addEventListener('click', () => navigate(`/h/${el.dataset.openWs}/overview`))
      );
    }

    if (currentTab === 'workloads') {
      bodyEl.innerHTML = `
        <div class="section-header-row">
          <div>
            <h2 style="font-size:1.35rem;font-weight:800;">Global Team Workloads</h2>
            <p class="muted" style="font-size:0.86rem;">Assign new tasks directly to any team member, monitor bandwidth, or redistribute work.</p>
          </div>
          <button class="btn btn-primary btn-sm" id="wl-add-task-btn">
            <i data-lucide="plus" style="width:15px;height:15px;"></i> Assign New Task
          </button>
        </div>
        ${
          data.workloads.length
            ? `<div class="hackathon-grid">
                ${data.workloads
                  .map(
                    (w, idx) => `
                  <div class="surface-card spotlight-card stagger-target" style="padding:20px;--stagger-i:${idx};display:flex;flex-direction:column;gap:12px;">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
                      <div style="min-width:0;">
                        <strong style="font-size:1rem;">${escapeHtml(w.fullName || w.firstName)}</strong>
                        <div class="subtle" style="font-size:0.76rem;">${escapeHtml(w.hackathonName)} · ${escapeHtml(w.role)}</div>
                      </div>
                      ${
                        w.isOverloaded
                          ? `<span class="badge badge-danger">Overloaded</span>`
                          : `<span class="badge badge-success">Balanced</span>`
                      }
                    </div>
                    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;text-align:center;padding:10px;border-radius:10px;background:var(--bg-subtle);">
                      <div><div class="mono" style="font-weight:700;">${w.pendingCount}</div><div class="subtle" style="font-size:0.68rem;">Pending</div></div>
                      <div><div class="mono" style="font-weight:700;">${w.inProgressCount}</div><div class="subtle" style="font-size:0.68rem;">Active</div></div>
                      <div><div class="mono" style="font-weight:700;">${w.estimatedHoursRemaining}h</div><div class="subtle" style="font-size:0.68rem;">Est. Left</div></div>
                      <div><div class="mono" style="font-weight:700;color:${w.overdueCount ? 'var(--status-danger)' : 'inherit'};">${w.overdueCount}</div><div class="subtle" style="font-size:0.68rem;">Overdue</div></div>
                    </div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:auto;">
                      <button class="btn btn-primary btn-sm" style="flex:1;" data-assign-member="${escapeHtml(w.memberId)}" data-assign-hack="${escapeHtml(w.hackathonId)}">
                        <i data-lucide="plus" style="width:14px;height:14px;"></i> Assign Task
                      </button>
                      <button class="btn btn-secondary btn-sm" style="flex:1;" data-redistribute-member="${escapeHtml(w.memberId)}" data-redistribute-hack="${escapeHtml(w.hackathonId)}">
                        Redistribute
                      </button>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>`
            : `<div class="empty-state"><p class="muted">No team members provisioned yet.</p></div>`
        }
      `;

      bodyEl.querySelector('#wl-add-task-btn')?.addEventListener('click', () => openNewTaskFromAdmin());
      bodyEl.querySelectorAll('[data-assign-member]').forEach((btn) =>
        btn.addEventListener('click', () =>
          openNewTaskFromAdmin({
            defaultHackathonId: btn.dataset.assignHack,
            defaultAssigneeId: btn.dataset.assignMember,
          })
        )
      );

      bodyEl.querySelectorAll('[data-redistribute-member]').forEach((btn) =>
        btn.addEventListener('click', () => {
          const memberId = btn.dataset.redistributeMember;
          const hackId = btn.dataset.redistributeHack;
          const hackTasks = data.pendingWork.filter(
            (t) =>
              String(t.hackathonId) === hackId &&
              (t.assignees || []).some((a) => String(a) === memberId)
          );
          const hackMembers = data.workloads.filter((w) => String(w.hackathonId) === hackId && w.isActive);

          openModal({
            title: 'Redistribute Member Tasks',
            subtitle: 'Reassign pending tasks to another active member in the same hackathon.',
            bodyHtml: hackTasks.length
              ? `<div style="display:flex;flex-direction:column;gap:12px;">
                  ${hackTasks
                    .map(
                      (t) => `
                    <div style="padding:12px;border-radius:11px;background:var(--bg-subtle);border:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
                      <div>
                        <strong style="font-size:0.9rem;">${escapeHtml(t.title)}</strong>
                        <div class="subtle" style="font-size:0.75rem;">${t.estimatedHours}h · ${escapeHtml(t.deadlineMeta.label)}</div>
                      </div>
                      <div style="display:flex;gap:8px;align-items:center;">
                        <select class="select" style="min-height:36px;min-width:150px;" data-reassign-sel="${escapeHtml(t._id)}">
                          ${hackMembers
                            .map(
                              (hm) => `<option value="${escapeHtml(hm.memberId)}" ${hm.memberId === memberId ? 'selected' : ''}>${escapeHtml(hm.fullName || hm.firstName)}</option>`
                            )
                            .join('')}
                        </select>
                        <button class="btn btn-primary btn-sm" data-reassign-save="${escapeHtml(t._id)}">Reassign</button>
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
              : '<p class="muted">This member has no pending tasks to redistribute.</p>',
            footerHtml: '<button class="btn btn-ghost" id="rd-close">Close</button>',
            onMount: (mRoot) => {
              mRoot.querySelector('#rd-close').addEventListener('click', closeModal);
              mRoot.querySelectorAll('[data-reassign-save]').forEach((saveBtn) =>
                saveBtn.addEventListener('click', async () => {
                  const taskId = saveBtn.dataset.reassignSave;
                  const newMemberId = mRoot.querySelector(`[data-reassign-sel="${taskId}"]`).value;
                  await api.post(`/api/admin/tasks/${taskId}/reassign`, {
                    assignees: [newMemberId],
                  });
                  showToast('Task reassigned.', 'success');
                  closeModal();
                  await loadAdminData();
                  renderShell('workloads');
                })
              );
            },
          });
        })
      );
    }

    if (currentTab === 'hackathons') {
      bodyEl.innerHTML = `
        <div class="section-header-row">
          <div>
            <h2 style="font-size:1.35rem;font-weight:800;">All Hackathons (${data.hackathons.length})</h2>
            <p class="muted" style="font-size:0.86rem;">Open any workspace directly, archive finished hackathons, or permanently delete.</p>
          </div>
          <button class="btn btn-primary btn-sm" id="hacks-create-btn">
            <i data-lucide="plus" style="width:15px;height:15px;"></i> Create Hackathon
          </button>
        </div>

        ${
          data.hackathons.length
            ? `<div class="hackathon-grid">
                ${data.hackathons
                  .map(
                    (h, idx) => `
                  <div class="surface-card spotlight-card stagger-target" style="padding:20px;display:flex;flex-direction:column;gap:14px;--stagger-i:${idx};">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
                      <div style="display:flex;align-items:center;gap:12px;min-width:0;">
                        ${renderHackathonLogo(h, 48)}
                        <div style="min-width:0;">
                          <h3 style="font-size:1.08rem;font-weight:700;">${escapeHtml(h.name)}</h3>
                          <div class="subtle" style="font-size:0.78rem;">${escapeHtml(h.college)} · Team ${escapeHtml(h.teamName)}</div>
                        </div>
                      </div>
                      ${renderRingGauge(h.stats.completionPercentage, 44, 4)}
                    </div>
                    <div style="display:flex;flex-wrap:wrap;gap:6px;">
                      ${hackathonStatusBadge(h.status)}
                      ${healthBadge(h.health)}
                      ${deadlineBadge(h.deadlineMeta)}
                      <span class="badge badge-neutral">${h.projectCount || 0} Project(s)</span>
                      <span class="badge badge-neutral">${h.memberCount || 0} Member(s)</span>
                    </div>
                    <div style="display:flex;flex-wrap:wrap;gap:8px;padding-top:10px;border-top:1px solid var(--border-subtle);margin-top:auto;">
                      <button class="btn btn-primary btn-sm" data-open-ws="${escapeHtml(h.slug)}">Open Workspace</button>
                      <button class="btn btn-secondary btn-sm" data-hack-add-task="${escapeHtml(h._id)}">+ Task</button>
                      <button class="btn btn-secondary btn-sm" data-hack-add-proj="${escapeHtml(h._id)}">+ Project</button>
                      <button class="btn btn-secondary btn-sm" data-manage-creds="${escapeHtml(h._id)}">Credentials</button>
                      ${
                        h.status !== 'archived'
                          ? `<button class="btn btn-ghost btn-sm" data-archive-hack="${escapeHtml(h._id)}">Archive</button>`
                          : ''
                      }
                      <button class="btn btn-danger btn-sm" data-delete-hack="${escapeHtml(h._id)}">Delete</button>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>`
            : `<div class="empty-state"><p class="muted">No hackathons yet. Create your first hackathon workspace.</p></div>`
        }
      `;

      bodyEl.querySelector('#hacks-create-btn').addEventListener('click', () => renderShell('create'));
      bodyEl.querySelectorAll('[data-open-ws]').forEach((b) =>
        b.addEventListener('click', () => navigate(`/h/${b.dataset.openWs}/overview`))
      );
      bodyEl.querySelectorAll('[data-hack-add-task]').forEach((b) =>
        b.addEventListener('click', () =>
          openNewTaskFromAdmin({ defaultHackathonId: b.dataset.hackAddTask })
        )
      );
      bodyEl.querySelectorAll('[data-hack-add-proj]').forEach((b) =>
        b.addEventListener('click', () =>
          openNewProjectFromAdmin(b.dataset.hackAddProj)
        )
      );
      bodyEl.querySelectorAll('[data-manage-creds]').forEach((b) =>
        b.addEventListener('click', () => renderShell('credentials'))
      );
      bodyEl.querySelectorAll('[data-archive-hack]').forEach((b) =>
        b.addEventListener('click', async () => {
          await api.post(`/api/admin/hackathons/${b.dataset.archiveHack}/archive`, {});
          showToast('Hackathon archived.', 'info');
          await loadAdminData();
          renderShell('hackathons');
        })
      );
      bodyEl.querySelectorAll('[data-delete-hack]').forEach((b) =>
        b.addEventListener('click', () => {
          const h = data.hackathons.find((x) => String(x._id) === b.dataset.deleteHack);
          if (!h) return;
          openModal({
            title: `Permanently Delete "${h.name}"`,
            subtitle: 'This cascades and removes all projects, tasks, members, activities, and announcements.',
            bodyHtml: `
              <div class="field">
                <label class="field-label">Type <strong>${escapeHtml(h.name)}</strong> to confirm deletion:</label>
                <input id="del-confirm-input" class="input" placeholder="${escapeHtml(h.name)}" />
              </div>
            `,
            footerHtml: `
              <button class="btn btn-ghost" id="del-cancel">Cancel</button>
              <button class="btn btn-danger" id="del-confirm-btn">Delete Permanently</button>
            `,
            onMount: (mRoot) => {
              mRoot.querySelector('#del-cancel').addEventListener('click', closeModal);
              mRoot.querySelector('#del-confirm-btn').addEventListener('click', async () => {
                try {
                  await api.delete(`/api/admin/hackathons/${h._id}`, {
                    confirmName: mRoot.querySelector('#del-confirm-input').value,
                  });
                  showToast(`Hackathon "${h.name}" deleted.`, 'info');
                  closeModal();
                  await loadAdminData();
                  renderShell('hackathons');
                } catch (err) {
                  showToast(err.message, 'error');
                }
              });
            },
          });
        })
      );
    }

    if (currentTab === 'credentials') {
      bodyEl.innerHTML = `
        <div class="section-header-row">
          <div>
            <h2 style="font-size:1.35rem;font-weight:800;">Member Credentials Vault</h2>
            <p class="muted" style="font-size:0.86rem;">Access codes are stored as salted bcrypt hashes. Regenerate to issue a new one-time code, or revoke access immediately.</p>
          </div>
        </div>

        ${
          credentials.length
            ? `<div class="table-wrap">
                <table class="data-table mobile-cards">
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Hackathon</th>
                      <th>Code Hint</th>
                      <th>Status</th>
                      <th>Issued</th>
                      <th>Last Login</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${credentials
                      .map(
                        (c) => `
                      <tr>
                        <td data-label="Member">
                          <strong>${escapeHtml(c.fullName || c.firstName)}</strong>
                          <div class="subtle mono" style="font-size:0.74rem;">@${escapeHtml(c.firstName)} · ${escapeHtml(c.role)}</div>
                        </td>
                        <td data-label="Hackathon">${escapeHtml(c.hackathonName)}</td>
                        <td data-label="Code Hint"><span class="mono badge badge-neutral">${escapeHtml(c.accessCodeHint || '••••')}</span></td>
                        <td data-label="Status">
                          ${
                            c.isActive
                              ? '<span class="badge badge-success">Active</span>'
                              : '<span class="badge badge-danger">Revoked</span>'
                          }
                        </td>
                        <td data-label="Issued" class="subtle" style="font-size:0.8rem;">${escapeHtml(formatShortDate(c.credentialCreatedAt))}</td>
                        <td data-label="Last Login" class="subtle" style="font-size:0.8rem;">${c.lastLoginAt ? escapeHtml(formatDateTime(c.lastLoginAt)) : 'Never'}</td>
                        <td data-label="">
                          <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;">
                            <button class="btn btn-secondary btn-sm" data-regen-cred="${escapeHtml(c._id)}">Regenerate</button>
                            ${
                              c.isActive
                                ? `<button class="btn btn-danger btn-sm" data-revoke-cred="${escapeHtml(c._id)}">Revoke</button>`
                                : `<button class="btn btn-primary btn-sm" data-reactivate-cred="${escapeHtml(c._id)}">Reactivate</button>`
                            }
                          </div>
                        </td>
                      </tr>
                    `
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
            : `<div class="empty-state"><p class="muted">No team credentials issued yet.</p></div>`
        }
      `;

      const showNewCredModal = (res, titleText) => {
        openModal({
          title: titleText,
          subtitle: 'Copy and deliver this new access code securely. It cannot be retrieved again.',
          bodyHtml: `
            <div class="credential-reveal-card">
              <div>
                <strong>${escapeHtml(res.member.fullName || res.member.firstName)}</strong>
                <div class="subtle mono" style="font-size:0.78rem;">First name: ${escapeHtml(res.member.firstName)}</div>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span class="code-chip">${escapeHtml(res.accessCode)}</span>
                <button class="btn btn-secondary btn-sm" id="copy-cred-one">Copy</button>
              </div>
            </div>
          `,
          footerHtml: '<button class="btn btn-primary" id="done-cred-one">Done</button>',
          onMount: (mRoot) => {
            mRoot.querySelector('#copy-cred-one').addEventListener('click', () =>
              copyToClipboard(res.accessCode, 'Access code copied!')
            );
            mRoot.querySelector('#done-cred-one').addEventListener('click', async () => {
              closeModal();
              await loadAdminData();
              renderShell('credentials');
            });
          },
        });
      };

      bodyEl.querySelectorAll('[data-regen-cred]').forEach((b) =>
        b.addEventListener('click', async () => {
          const res = await api.post(`/api/admin/members/${b.dataset.regenCred}/regenerate-code`, {});
          showNewCredModal(res, 'Credential Regenerated');
        })
      );
      bodyEl.querySelectorAll('[data-revoke-cred]').forEach((b) =>
        b.addEventListener('click', async () => {
          await api.post(`/api/admin/members/${b.dataset.revokeCred}/revoke`, {});
          showToast('Member access revoked.', 'info');
          await loadAdminData();
          renderShell('credentials');
        })
      );
      bodyEl.querySelectorAll('[data-reactivate-cred]').forEach((b) =>
        b.addEventListener('click', async () => {
          const res = await api.post(`/api/admin/members/${b.dataset.reactivateCred}/reactivate`, {});
          showNewCredModal(res, 'Access Reactivated with New Code');
        })
      );
    }

    if (currentTab === 'create') {
      const draftMembers = [
        { firstName: 'sarthak', fullName: '', role: 'Full-Stack Developer', specialization: '' },
        { firstName: 'mayank', fullName: '', role: 'Lead Architect', specialization: '' },
      ];

      bodyEl.innerHTML = `
        <div class="section-header-row">
          <div>
            <h2 style="font-size:1.35rem;font-weight:800;">Create New Hackathon Workspace</h2>
            <p class="muted" style="font-size:0.86rem;">Provision an isolated workspace, upload logo branding, and issue unique member credentials.</p>
          </div>
        </div>

        <form id="create-hack-form" class="panel-card form-grid" style="max-width:860px;">
          <div class="form-grid-2">
            <div class="field"><label class="field-label" for="ch-name">Hackathon Name</label><input id="ch-name" class="input" required placeholder="e.g. Tech Fiesta" /></div>
            <div class="field"><label class="field-label" for="ch-college">College / Institution</label><input id="ch-college" class="input" required placeholder="e.g. PICT Pune" /></div>
          </div>

          <div class="form-grid-2">
            <div class="field"><label class="field-label" for="ch-city">City</label><input id="ch-city" class="input" placeholder="e.g. Pune" /></div>
            <div class="field"><label class="field-label" for="ch-team">Team Name</label><input id="ch-team" class="input" required placeholder="e.g. Team Zenith" /></div>
          </div>

          <div class="form-grid-2">
            <div class="field"><label class="field-label" for="ch-idea">Idea / Project Title</label><input id="ch-idea" class="input" required placeholder="e.g. SHIVAR" /></div>
            <div class="field"><label class="field-label" for="ch-prefix">Code Prefix (optional)</label><input id="ch-prefix" class="input mono" maxlength="4" placeholder="Auto (e.g. TF)" style="text-transform:uppercase;" /></div>
          </div>

          <div class="field"><label class="field-label" for="ch-desc">Short Project Description</label><textarea id="ch-desc" class="textarea" placeholder="Core problem statement and architectural vision…"></textarea></div>

          <div class="form-grid-2">
            <div class="field"><label class="field-label" for="ch-start">Start Date</label><input id="ch-start" class="input" type="date" required value="${toDateInputValue(new Date())}" /></div>
            <div class="field"><label class="field-label" for="ch-end">End Date</label><input id="ch-end" class="input" type="date" required value="${toDateInputValue(new Date(Date.now() + 7 * 86400000))}" /></div>
          </div>

          <div class="form-grid-2">
            <div class="field"><label class="field-label" for="ch-dl">Main Development Deadline</label><input id="ch-dl" class="input" type="date" required value="${toDateInputValue(new Date(Date.now() + 5 * 86400000))}" /></div>
            <div class="field">
              <label class="field-label">Hackathon Logo (PNG, JPG, WEBP)</label>
              <label class="dropzone" for="ch-logo">
                <div id="ch-logo-preview" class="hack-logo-fallback" style="width:46px;height:46px;">HF</div>
                <div>
                  <div style="font-size:0.86rem;font-weight:600;" id="ch-logo-name">Choose logo from device or gallery</div>
                  <div class="subtle" style="font-size:0.74rem;">Stored securely in MongoDB (max 3 MB)</div>
                </div>
                <input id="ch-logo" type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" />
              </label>
            </div>
          </div>

          <div class="form-grid-2">
            <label class="toggle-row">
              <span style="font-size:0.85rem;">List on public discovery page</span>
              <span class="switch"><input type="checkbox" id="ch-pub-list" checked /><span class="switch-slider"></span></span>
            </label>
            <label class="toggle-row">
              <span style="font-size:0.85rem;">Show progress publicly</span>
              <span class="switch"><input type="checkbox" id="ch-pub-prog" checked /><span class="switch-slider"></span></span>
            </label>
          </div>

          <div style="border-top:1px solid var(--border-subtle);padding-top:16px;">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
              <div>
                <h3 style="font-size:1rem;">Team Members</h3>
                <p class="subtle" style="font-size:0.78rem;">First names are normalized lowercase for login. Unique secure codes will be generated for each member.</p>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" id="ch-add-member">
                <i data-lucide="user-plus" style="width:14px;height:14px;"></i> Add Member
              </button>
            </div>
            <div id="ch-members-list" style="display:grid;gap:10px;"></div>
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;padding-top:8px;">
            <button type="submit" class="btn btn-primary btn-lg" id="ch-submit">
              <i data-lucide="sparkles" style="width:17px;height:17px;"></i>
              Create Hackathon & Generate Codes
            </button>
          </div>
        </form>
      `;

      const renderMemberRows = () => {
        const listEl = document.getElementById('ch-members-list');
        listEl.innerHTML = draftMembers
          .map(
            (m, i) => `
          <div class="member-draft-row">
            <input class="input" data-dm-idx="${i}" data-dm-field="firstName" value="${escapeHtml(m.firstName)}" placeholder="First name (login)" required style="min-height:36px;" />
            <input class="input" data-dm-idx="${i}" data-dm-field="fullName" value="${escapeHtml(m.fullName)}" placeholder="Full name (optional)" style="min-height:36px;" />
            <input class="input" data-dm-idx="${i}" data-dm-field="role" value="${escapeHtml(m.role)}" placeholder="Role" style="min-height:36px;" />
            <button type="button" class="btn btn-ghost btn-sm" data-dm-remove="${i}" aria-label="Remove member row">
              <i data-lucide="x" style="width:15px;height:15px;color:var(--status-danger-text);"></i>
            </button>
          </div>
        `
          )
          .join('');
        renderIcons();

        listEl.querySelectorAll('[data-dm-field]').forEach((inp) =>
          inp.addEventListener('input', () => {
            draftMembers[Number(inp.dataset.dmIdx)][inp.dataset.dmField] = inp.value;
          })
        );
        listEl.querySelectorAll('[data-dm-remove]').forEach((btn) =>
          btn.addEventListener('click', () => {
            draftMembers.splice(Number(btn.dataset.dmRemove), 1);
            renderMemberRows();
          })
        );
      };

      renderMemberRows();
      document.getElementById('ch-add-member').addEventListener('click', () => {
        draftMembers.push({ firstName: '', fullName: '', role: 'Developer', specialization: '' });
        renderMemberRows();
      });

      document.getElementById('ch-logo').addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        document.getElementById('ch-logo-name').textContent = file.name;
        const preview = document.getElementById('ch-logo-preview');
        const url = URL.createObjectURL(file);
        preview.outerHTML = `<img id="ch-logo-preview" src="${url}" class="hack-logo" style="width:46px;height:46px;" alt="Logo preview" />`;
      });

      document.getElementById('create-hack-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const submitBtn = document.getElementById('ch-submit');
        submitBtn.disabled = true;
        submitBtn.textContent = 'Provisioning workspace…';

        try {
          const fd = new FormData();
          fd.append('name', document.getElementById('ch-name').value.trim());
          fd.append('college', document.getElementById('ch-college').value.trim());
          fd.append('city', document.getElementById('ch-city').value.trim());
          fd.append('teamName', document.getElementById('ch-team').value.trim());
          fd.append('ideaTitle', document.getElementById('ch-idea').value.trim());
          fd.append('codePrefix', document.getElementById('ch-prefix').value.trim());
          fd.append('description', document.getElementById('ch-desc').value.trim());
          fd.append('startDate', document.getElementById('ch-start').value);
          fd.append('endDate', document.getElementById('ch-end').value);
          fd.append('mainDeadline', document.getElementById('ch-dl').value);
          fd.append(
            'publicSettings',
            JSON.stringify({
              isPubliclyListed: document.getElementById('ch-pub-list').checked,
              showProgress: document.getElementById('ch-pub-prog').checked,
              showTeamCount: true,
              showIdeaTitle: true,
            })
          );
          fd.append(
            'members',
            JSON.stringify(draftMembers.filter((m) => m.firstName.trim()))
          );
          const logoFile = document.getElementById('ch-logo').files?.[0];
          if (logoFile) fd.append('logo', logoFile);

          const res = await api.upload('/api/admin/hackathons', fd, 'POST');
          await loadAdminData();
          showToast(`Hackathon "${res.hackathon.name}" created!`, 'success');

          const allText = res.issuedCredentials
            .map((c) => `${c.firstName} -> ${c.accessCode}`)
            .join('\n');

          openModal({
            title: `${res.hackathon.name} — Issued Access Credentials`,
            subtitle: 'Save or distribute these codes now. Only salted hashes are stored in MongoDB.',
            size: 'lg',
            bodyHtml: `
              <div style="display:flex;flex-direction:column;gap:10px;">
                ${res.issuedCredentials
                  .map(
                    (c, idx) => `
                  <div class="credential-reveal-card">
                    <div>
                      <strong>${escapeHtml(c.fullName || c.firstName)}</strong>
                      <div class="subtle mono" style="font-size:0.78rem;">Login ID: ${escapeHtml(c.firstName)} · ${escapeHtml(c.role)}</div>
                    </div>
                    <div style="display:flex;align-items:center;gap:8px;">
                      <span class="code-chip">${escapeHtml(c.accessCode)}</span>
                      <button class="btn btn-secondary btn-sm" data-copy-one="${idx}">Copy</button>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>
            `,
            footerHtml: `
              <button class="btn btn-secondary" id="copy-all-creds">
                <i data-lucide="copy" style="width:15px;height:15px;"></i> Copy All
              </button>
              <button class="btn btn-primary" id="open-created-ws">Open Workspace</button>
            `,
            onMount: (mRoot) => {
              mRoot.querySelectorAll('[data-copy-one]').forEach((b) =>
                b.addEventListener('click', () => {
                  const c = res.issuedCredentials[Number(b.dataset.copyOne)];
                  copyToClipboard(`${c.firstName}: ${c.accessCode}`, `Copied code for ${c.firstName}.`);
                })
              );
              mRoot.querySelector('#copy-all-creds').addEventListener('click', () =>
                copyToClipboard(allText, 'All team credentials copied!')
              );
              mRoot.querySelector('#open-created-ws').addEventListener('click', () => {
                closeModal();
                navigate(`/h/${res.hackathon.slug}/overview`);
              });
            },
          });
        } catch (err) {
          showToast(err.message, 'error');
          submitBtn.disabled = false;
          submitBtn.textContent = 'Create Hackathon & Generate Codes';
        }
      });
    }
  };

  renderShell(activeTab);
}
