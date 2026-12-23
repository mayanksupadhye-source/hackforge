import { api } from './api.js';
import { spawnSparkBurst } from './motion.js';
import {
  deadlineBadge,
  escapeHtml,
  getInitials,
  priorityBadge,
  renderIcons,
  showToast,
  statusBadge,
  toDateInputValue,
} from './ui.js';

const PRESET_DAYS = [
  { id: '0', label: 'Today' },
  { id: '1', label: '1d' },
  { id: '2', label: '2d' },
  { id: '3', label: '3d' },
  { id: '7', label: '7d' },
  { id: 'custom', label: 'Date' },
  { id: 'none', label: 'Optional' },
];

/**
 * Renders an interactive Quick-Add + Batch Multi-Task Forge + Animated To-Do List.
 * Supports both Single-Hackathon Workspace mode and Cross-Hackathon Admin mode.
 */
export function renderTodoCommandWidget(container, {
  isAdmin = false,
  currentMemberId = null,
  hackathonId = '',
  hackathons = [],
  projects = [],
  members = [],
  tasks = [],
  canQuickAdd = true,
  defaultHackathonId = '',
  defaultProjectId = '',
  onOpenTask,
  onRefresh,
  title = 'Interactive Sprint To-Do Queue',
  subtitle = 'Check off tasks for spark completion, or forge single & multi-task sprints in seconds.',
}) {
  if (!container) return;

  const activeHacks = isAdmin ? hackathons.filter((h) => h.status !== 'archived') : [];
  let selectedHackId = hackathonId || defaultHackathonId || (activeHacks[0]?._id ? String(activeHacks[0]._id) : '');
  let selectedDaysPreset = '2';
  let customDateVal = toDateInputValue(new Date(Date.now() + 3 * 86400000));
  let selectedPriority = 'high';
  let batchMode = false;
  let todoFilter = 'active'; // 'active' | 'all' | 'completed'

  const getScopedProjects = (hId) =>
    isAdmin ? projects.filter((p) => String(p.hackathonId) === String(hId)) : projects;

  const getScopedMembers = (hId) =>
    isAdmin
      ? members.filter((m) => String(m.hackathonId) === String(hId) && m.isActive)
      : members.filter((m) => m.isActive);

  const batchRows = [
    { title: '', roleGuidance: '', targetDays: '1', priority: 'high', estimatedHours: 4, assignees: [] },
    { title: '', roleGuidance: '', targetDays: '2', priority: 'medium', estimatedHours: 6, assignees: [] },
    { title: '', roleGuidance: '', targetDays: 'none', priority: 'medium', estimatedHours: 4, assignees: [] },
  ];

  const render = () => {
    const scopedProjects = getScopedProjects(selectedHackId);
    const scopedMembers = getScopedMembers(selectedHackId);
    const chosenProjId =
      (defaultProjectId && scopedProjects.some((p) => String(p._id) === String(defaultProjectId))
        ? defaultProjectId
        : scopedProjects[0]?._id) || '';

    const visibleTasks = tasks.filter((t) => {
      if (todoFilter === 'active') return t.status !== 'completed';
      if (todoFilter === 'completed') return t.status === 'completed';
      return true;
    });

    container.innerHTML = `
      <div class="todo-command-shell surface-card beam-border">
        <div class="todo-command-header">
          <div style="min-width:0;">
            <div class="panel-title">
              <i data-lucide="list-checks" style="width:18px;height:18px;color:var(--accent-primary-bright);"></i>
              <span>${escapeHtml(title)}</span>
              <span class="badge badge-accent mono">${tasks.filter((t) => t.status !== 'completed').length} open</span>
            </div>
            <p class="muted" style="font-size:0.81rem;margin-top:3px;">${escapeHtml(subtitle)}</p>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <div class="segmented">
              <button type="button" class="segmented-btn ${todoFilter === 'active' ? 'active' : ''}" data-tf="active">Open</button>
              <button type="button" class="segmented-btn ${todoFilter === 'completed' ? 'active' : ''}" data-tf="completed">Done</button>
              <button type="button" class="segmented-btn ${todoFilter === 'all' ? 'active' : ''}" data-tf="all">All</button>
            </div>
            ${
              canQuickAdd
                ? `<button type="button" class="btn ${batchMode ? 'btn-primary' : 'btn-secondary'} btn-sm" id="td-toggle-batch">
                    <i data-lucide="layers" style="width:14px;height:14px;"></i>
                    <span>${batchMode ? 'Single Quick-Add' : 'Batch Sprint Add'}</span>
                  </button>`
                : ''
            }
          </div>
        </div>

        ${
          canQuickAdd
            ? `<div class="todo-forge-box">
                ${
                  isAdmin && activeHacks.length
                    ? `<div class="todo-forge-context-row">
                        <div class="field" style="flex:1;min-width:160px;">
                          <label class="field-label" style="font-size:0.74rem;">Hackathon</label>
                          <select id="td-hack-sel" class="select" style="min-height:36px;padding:6px 32px 6px 10px;font-size:0.84rem;">
                            ${activeHacks
                              .map(
                                (h) =>
                                  `<option value="${escapeHtml(h._id)}" ${
                                    String(h._id) === String(selectedHackId) ? 'selected' : ''
                                  }>${escapeHtml(h.name)}</option>`
                              )
                              .join('')}
                          </select>
                        </div>
                        <div class="field" style="flex:1;min-width:160px;">
                          <label class="field-label" style="font-size:0.74rem;">Project</label>
                          <select id="td-proj-sel" class="select" style="min-height:36px;padding:6px 32px 6px 10px;font-size:0.84rem;">
                            ${
                              scopedProjects.length
                                ? scopedProjects
                                    .map(
                                      (p) =>
                                        `<option value="${escapeHtml(p._id)}" ${
                                          String(p._id) === String(chosenProjId) ? 'selected' : ''
                                        }>${escapeHtml(p.name)}</option>`
                                    )
                                    .join('')
                                : '<option value="">No project yet — create in Projects</option>'
                            }
                          </select>
                        </div>
                      </div>`
                    : `<div class="todo-forge-context-row">
                        <div class="field" style="flex:1;min-width:180px;">
                          <label class="field-label" style="font-size:0.74rem;">Target Project</label>
                          <select id="td-proj-sel" class="select" style="min-height:36px;padding:6px 32px 6px 10px;font-size:0.84rem;">
                            ${
                              scopedProjects.length
                                ? scopedProjects
                                    .map(
                                      (p) =>
                                        `<option value="${escapeHtml(p._id)}" ${
                                          String(p._id) === String(chosenProjId) ? 'selected' : ''
                                        }>${escapeHtml(p.name)}</option>`
                                    )
                                    .join('')
                                : '<option value="">No project yet</option>'
                            }
                          </select>
                        </div>
                      </div>`
                }

                ${
                  !batchMode
                    ? `<form id="td-quick-form" class="todo-quick-form">
                        <div class="todo-quick-main">
                          <input id="td-quick-title" class="input" placeholder="Add a deliverable or feature (e.g. Build buyer auth API)…" required />
                          <input id="td-quick-role-note" class="input" placeholder="Role instructions / expected output (optional)…" />
                        </div>

                        <div class="todo-quick-controls">
                          <div class="todo-pill-group" role="group" aria-label="Over in days">
                            <span class="subtle" style="font-size:0.72rem;font-weight:700;margin-right:4px;">OVER IN:</span>
                            ${PRESET_DAYS.map(
                              (p) => `
                              <button type="button" class="day-pill ${selectedDaysPreset === p.id ? 'active' : ''}" data-day-pill="${p.id}">
                                ${p.label}
                              </button>
                            `
                            ).join('')}
                            ${
                              selectedDaysPreset === 'custom'
                                ? `<input type="date" id="td-custom-date" class="input" value="${customDateVal}" style="width:140px;min-height:30px;padding:4px 8px;font-size:0.78rem;" />`
                                : ''
                            }
                          </div>

                          <div class="todo-pill-group" role="group" aria-label="Priority">
                            ${['critical', 'high', 'medium', 'low']
                              .map(
                                (pr) => `
                              <button type="button" class="prio-pill prio-${pr} ${selectedPriority === pr ? 'active' : ''}" data-prio-pill="${pr}">
                                ${pr}
                              </button>
                            `
                              )
                              .join('')}
                          </div>
                        </div>

                        <div class="todo-assign-bar">
                          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;flex:1;min-width:0;">
                            <span class="subtle" style="font-size:0.72rem;font-weight:700;">ASSIGN TO:</span>
                            <button type="button" class="day-pill" id="td-assign-everyone">Everyone</button>
                            ${scopedMembers
                              .map(
                                (m) => `
                              <label class="assign-chip">
                                <input type="checkbox" name="td-assignee" value="${escapeHtml(m.memberId || m._id)}" />
                                <span>${escapeHtml(m.fullName || m.firstName)}</span>
                                <small>${escapeHtml(m.role)}</small>
                              </label>
                            `
                              )
                              .join('')}
                          </div>
                          <button type="submit" class="btn btn-primary btn-sm" id="td-quick-submit">
                            <i data-lucide="zap" style="width:14px;height:14px;"></i>
                            Add Task
                          </button>
                        </div>
                      </form>`
                    : `<div class="todo-batch-panel">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
                          <div class="muted" style="font-size:0.8rem;">
                            Add multiple tasks in one shot or paste a newline-separated list below.
                          </div>
                          <div style="display:flex;gap:6px;">
                            <button type="button" class="btn btn-secondary btn-sm" id="td-batch-paste-btn">Paste Lines</button>
                            <button type="button" class="btn btn-secondary btn-sm" id="td-batch-add-row">+ Add Row</button>
                          </div>
                        </div>

                        <div id="td-paste-box" style="display:none;margin-bottom:10px;">
                          <textarea id="td-paste-text" class="textarea" style="min-height:80px;" placeholder="One task per line, e.g.:&#10;Farmer authentication&#10;Real-time GPS tracking&#10;Payment gateway"></textarea>
                          <div style="display:flex;justify-content:flex-end;margin-top:6px;">
                            <button type="button" class="btn btn-primary btn-sm" id="td-paste-apply">Convert Lines to Task Rows</button>
                          </div>
                        </div>

                        <div id="td-batch-rows" class="todo-batch-rows"></div>

                        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;">
                          <button type="button" class="btn btn-primary" id="td-batch-launch">
                            <i data-lucide="rocket" style="width:15px;height:15px;"></i>
                            Launch All Sprint Tasks
                          </button>
                        </div>
                      </div>`
                }
              </div>`
            : ''
        }

        <div class="todo-list-items">
          ${
            visibleTasks.length
              ? visibleTasks
                  .map((t, idx) => {
                    const isDone = t.status === 'completed';
                    const canToggle =
                      isAdmin ||
                      (currentMemberId &&
                        (t.assignees || []).some((a) => String(a._id || a) === String(currentMemberId)));
                    const targetLabel =
                      t.targetDays !== null && t.targetDays !== undefined && !isDone
                        ? t.targetDays === 0
                          ? 'Target: Today'
                          : `Target: ${t.targetDays}d sprint`
                        : '';
                    return `
                    <div class="todo-row prio-edge-${escapeHtml(t.priority)} ${isDone ? 'is-completed' : ''} stagger-target" style="--stagger-i:${Math.min(idx, 12)};" data-todo-row="${escapeHtml(t._id)}">
                      <button
                        type="button"
                        class="todo-check-btn ${isDone ? 'checked' : ''}"
                        data-todo-toggle="${escapeHtml(t._id)}"
                        ${canToggle ? '' : 'disabled title="Only assigned members or admin can toggle"'}
                        aria-label="Toggle task completion"
                      >
                        <svg viewBox="0 0 24 24" class="todo-check-svg">
                          <path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
                        </svg>
                      </button>

                      <div class="todo-row-body" data-todo-open="${escapeHtml(t._id)}">
                        <div class="todo-row-top">
                          <span class="todo-row-title">${escapeHtml(t.title)}</span>
                          <div class="todo-row-badges">
                            ${priorityBadge(t.priority)}
                            ${deadlineBadge(t.deadlineMeta)}
                            ${targetLabel ? `<span class="badge badge-cyan mono" style="font-size:0.7rem;">${escapeHtml(targetLabel)}</span>` : ''}
                          </div>
                        </div>

                        <div class="todo-row-meta">
                          <span class="todo-proj-pill">
                            ${
                              t.projectLogoUrl
                                ? `<img src="${escapeHtml(t.projectLogoUrl)}" alt="" class="todo-mini-logo" />`
                                : ''
                            }
                            ${t.hackathonName ? `${escapeHtml(t.hackathonName)} · ` : ''}${escapeHtml(t.projectName || 'Project')}
                          </span>
                          <span>${statusBadge(t.status)}</span>
                          <span class="mono subtle" style="font-size:0.74rem;">${t.estimatedHours || 0}h est</span>
                          ${
                            (t.assigneeDetails || []).length
                              ? `<span class="todo-assignee-inline">
                                  ${t.assigneeDetails
                                    .map(
                                      (a) =>
                                        `<span class="avatar" style="width:20px;height:20px;font-size:0.6rem;" title="${escapeHtml(a.fullName || a.firstName)} (${escapeHtml(a.role || '')})">${escapeHtml(getInitials(a.firstName))}</span><span>${escapeHtml(a.fullName || a.firstName)}${a.role ? ` (${escapeHtml(a.role)})` : ''}</span>`
                                    )
                                    .join(' · ')}
                                </span>`
                              : `<span class="subtle" style="font-size:0.75rem;">Unassigned</span>`
                          }
                        </div>

                        ${
                          t.roleGuidance
                            ? `<div class="todo-role-guidance">
                                <i data-lucide="compass" style="width:13px;height:13px;flex-shrink:0;color:var(--accent-primary-bright);"></i>
                                <span><strong>Role Scope:</strong> ${escapeHtml(t.roleGuidance)}</span>
                              </div>`
                            : ''
                        }
                      </div>
                    </div>
                  `;
                  })
                  .join('')
              : `<div class="empty-state" style="padding:32px 18px;">
                  <div class="empty-icon"><i data-lucide="check-circle-2"></i></div>
                  <h4>${todoFilter === 'completed' ? 'No completed tasks yet' : 'Sprint queue is clear'}</h4>
                  <p class="muted" style="font-size:0.84rem;">Use the Quick-Add bar or Batch Sprint Add above to add tasks with exact day deadlines or flexible timelines.</p>
                </div>`
          }
        </div>
      </div>
    `;

    renderIcons();

    const renderBatchRows = () => {
      const wrap = container.querySelector('#td-batch-rows');
      if (!wrap) return;
      wrap.innerHTML = batchRows
        .map(
          (row, rIdx) => `
        <div class="batch-row-card" data-batch-idx="${rIdx}">
          <div class="batch-row-top">
            <input class="input" data-br-field="title" value="${escapeHtml(row.title)}" placeholder="Task #${rIdx + 1} title…" style="min-height:36px;flex:2;min-width:180px;" />
            <input class="input" data-br-field="roleGuidance" value="${escapeHtml(row.roleGuidance)}" placeholder="Role instructions for assignee…" style="min-height:36px;flex:2;min-width:170px;" />
            <select class="select" data-br-field="targetDays" style="min-height:36px;width:120px;">
              <option value="0" ${row.targetDays === '0' ? 'selected' : ''}>Today</option>
              <option value="1" ${row.targetDays === '1' ? 'selected' : ''}>Over in 1d</option>
              <option value="2" ${row.targetDays === '2' ? 'selected' : ''}>Over in 2d</option>
              <option value="3" ${row.targetDays === '3' ? 'selected' : ''}>Over in 3d</option>
              <option value="5" ${row.targetDays === '5' ? 'selected' : ''}>Over in 5d</option>
              <option value="7" ${row.targetDays === '7' ? 'selected' : ''}>Over in 7d</option>
              <option value="14" ${row.targetDays === '14' ? 'selected' : ''}>Over in 14d</option>
              <option value="none" ${row.targetDays === 'none' ? 'selected' : ''}>Optional</option>
            </select>
            <select class="select" data-br-field="priority" style="min-height:36px;width:110px;">
              <option value="critical" ${row.priority === 'critical' ? 'selected' : ''}>Critical</option>
              <option value="high" ${row.priority === 'high' ? 'selected' : ''}>High</option>
              <option value="medium" ${row.priority === 'medium' ? 'selected' : ''}>Medium</option>
              <option value="low" ${row.priority === 'low' ? 'selected' : ''}>Low</option>
            </select>
            <button type="button" class="btn btn-ghost btn-sm" data-br-remove="${rIdx}" aria-label="Remove row">
              <i data-lucide="x" style="width:14px;height:14px;color:var(--status-danger-text);"></i>
            </button>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:8px;">
            <span class="subtle" style="font-size:0.7rem;font-weight:700;">ASSIGN:</span>
            ${scopedMembers
              .map((m) => {
                const mId = String(m.memberId || m._id);
                const checked = row.assignees.includes(mId);
                return `
                <label class="assign-chip">
                  <input type="checkbox" data-br-assignee="${mId}" ${checked ? 'checked' : ''} />
                  <span>${escapeHtml(m.fullName || m.firstName)}</span>
                </label>
              `;
              })
              .join('')}
          </div>
        </div>
      `
        )
        .join('');
      renderIcons();

      wrap.querySelectorAll('.batch-row-card').forEach((card) => {
        const idx = Number(card.dataset.batchIdx);
        card.querySelectorAll('[data-br-field]').forEach((el) => {
          el.addEventListener('input', () => {
            batchRows[idx][el.dataset.brField] = el.value;
          });
          el.addEventListener('change', () => {
            batchRows[idx][el.dataset.brField] = el.value;
          });
        });
        card.querySelectorAll('[data-br-assignee]').forEach((cb) => {
          cb.addEventListener('change', () => {
            const id = cb.dataset.brAssignee;
            if (cb.checked && !batchRows[idx].assignees.includes(id)) {
              batchRows[idx].assignees.push(id);
            } else if (!cb.checked) {
              batchRows[idx].assignees = batchRows[idx].assignees.filter((x) => x !== id);
            }
          });
        });
        card.querySelector('[data-br-remove]')?.addEventListener('click', () => {
          batchRows.splice(idx, 1);
          renderBatchRows();
        });
      });
    };

    if (batchMode) renderBatchRows();

    // Event bindings
    container.querySelectorAll('[data-tf]').forEach((btn) =>
      btn.addEventListener('click', () => {
        todoFilter = btn.dataset.tf;
        render();
      })
    );

    container.querySelector('#td-toggle-batch')?.addEventListener('click', () => {
      batchMode = !batchMode;
      render();
    });

    container.querySelector('#td-hack-sel')?.addEventListener('change', (e) => {
      selectedHackId = e.target.value;
      render();
    });

    container.querySelectorAll('[data-day-pill]').forEach((btn) =>
      btn.addEventListener('click', () => {
        selectedDaysPreset = btn.dataset.dayPill;
        render();
      })
    );

    container.querySelectorAll('[data-prio-pill]').forEach((btn) =>
      btn.addEventListener('click', () => {
        selectedPriority = btn.dataset.prioPill;
        container.querySelectorAll('[data-prio-pill]').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
      })
    );

    container.querySelector('#td-assign-everyone')?.addEventListener('click', () => {
      const boxes = Array.from(container.querySelectorAll('input[name="td-assignee"]'));
      const allChecked = boxes.length > 0 && boxes.every((b) => b.checked);
      boxes.forEach((b) => {
        b.checked = !allChecked;
      });
    });

    container.querySelector('#td-quick-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const targetHackId = selectedHackId || hackathonId;
      const projectId = container.querySelector('#td-proj-sel')?.value;
      if (!targetHackId || !projectId) {
        showToast('Select or create a project first.', 'warning');
        return;
      }

      const titleVal = container.querySelector('#td-quick-title').value.trim();
      const roleGuidance = container.querySelector('#td-quick-role-note').value.trim();
      const assignees = Array.from(container.querySelectorAll('input[name="td-assignee"]:checked')).map(
        (el) => el.value
      );

      let targetDays = null;
      let deadline = null;
      if (selectedDaysPreset === 'custom') {
        deadline = container.querySelector('#td-custom-date')?.value || customDateVal;
      } else if (selectedDaysPreset !== 'none') {
        targetDays = Number(selectedDaysPreset);
      }

      const btn = container.querySelector('#td-quick-submit');
      btn.disabled = true;
      try {
        await api.post(`/api/workspaces/${targetHackId}/tasks`, {
          projectId,
          title: titleVal,
          roleGuidance,
          priority: selectedPriority,
          status: 'not_started',
          assignees,
          targetDays,
          deadline,
        });
        showToast('Task added & assignees notified!', 'success');
        if (onRefresh) await onRefresh();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });

    container.querySelector('#td-batch-add-row')?.addEventListener('click', () => {
      batchRows.push({
        title: '',
        roleGuidance: '',
        targetDays: '2',
        priority: 'medium',
        estimatedHours: 4,
        assignees: [],
      });
      renderBatchRows();
    });

    container.querySelector('#td-batch-paste-btn')?.addEventListener('click', () => {
      const box = container.querySelector('#td-paste-box');
      if (box) box.style.display = box.style.display === 'none' ? 'block' : 'none';
    });

    container.querySelector('#td-paste-apply')?.addEventListener('click', () => {
      const text = container.querySelector('#td-paste-text')?.value || '';
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.replace(/^[-*\d.)\s]+/, '').trim())
        .filter(Boolean);
      if (!lines.length) return;
      batchRows.length = 0;
      for (const line of lines) {
        batchRows.push({
          title: line,
          roleGuidance: '',
          targetDays: '2',
          priority: 'medium',
          estimatedHours: 4,
          assignees: [],
        });
      }
      container.querySelector('#td-paste-box').style.display = 'none';
      renderBatchRows();
    });

    container.querySelector('#td-batch-launch')?.addEventListener('click', async () => {
      const targetHackId = selectedHackId || hackathonId;
      const projectId = container.querySelector('#td-proj-sel')?.value;
      const validRows = batchRows.filter((r) => r.title.trim());
      if (!targetHackId || !projectId) {
        showToast('Select or create a project first.', 'warning');
        return;
      }
      if (!validRows.length) {
        showToast('Enter at least one task title.', 'warning');
        return;
      }

      const btn = container.querySelector('#td-batch-launch');
      btn.disabled = true;
      try {
        await api.post(`/api/workspaces/${targetHackId}/tasks/batch`, {
          defaultProjectId: projectId,
          tasks: validRows.map((r) => ({
            projectId,
            title: r.title.trim(),
            roleGuidance: r.roleGuidance.trim(),
            priority: r.priority,
            estimatedHours: Number(r.estimatedHours || 4),
            assignees: r.assignees,
            targetDays: r.targetDays === 'none' ? null : Number(r.targetDays),
          })),
        });
        showToast(`Launched ${validRows.length} tasks and notified assignees!`, 'success');
        batchMode = false;
        if (onRefresh) await onRefresh();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });

    // Animated To-Do Completion Toggle with Spark Burst
    container.querySelectorAll('[data-todo-toggle]').forEach((btn) =>
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const taskId = btn.dataset.todoToggle;
        const taskObj = tasks.find((t) => String(t._id) === String(taskId));
        if (!taskObj) return;
        const nextStatus = taskObj.status === 'completed' ? 'in_progress' : 'completed';

        if (nextStatus === 'completed') {
          btn.classList.add('checked');
          btn.closest('.todo-row')?.classList.add('is-completed');
          spawnSparkBurst(btn);
        }

        try {
          await api.patch(`/api/workspaces/${taskObj.hackathonId}/tasks/${taskId}`, {
            status: nextStatus,
          });
          showToast(
            nextStatus === 'completed' ? `Completed "${taskObj.title}"!` : `Reopened "${taskObj.title}".`,
            nextStatus === 'completed' ? 'success' : 'info'
          );
          if (onRefresh) await onRefresh();
        } catch (err) {
          showToast(err.message, 'error');
          render();
        }
      })
    );

    container.querySelectorAll('[data-todo-open]').forEach((el) =>
      el.addEventListener('click', () => {
        const taskObj = tasks.find((t) => String(t._id) === String(el.dataset.todoOpen));
        if (taskObj && onOpenTask) onOpenTask(taskObj);
      })
    );
  };

  render();
}
