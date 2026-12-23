import { api } from '../core/api.js';
import {
  closeModal,
  deadlineBadge,
  escapeHtml,
  openModal,
  priorityBadge,
  renderIcons,
  showToast,
  statusBadge,
  TASK_STATUS_META,
  toDateInputValue,
} from '../core/ui.js';

export function openTaskModal({
  hackathonId,
  task = null,
  projects = [],
  members = [],
  allTasks = [],
  isAdmin = false,
  currentMemberId = null,
  defaultProjectId = '',
  onSaved,
}) {
  const isEdit = Boolean(task);
  const isAssignedToMe =
    isEdit &&
    currentMemberId &&
    (task.assignees || []).some((id) => String(id._id || id) === String(currentMemberId));

  const canEditAll = isAdmin || !isEdit;
  const canEditProgress = isAdmin || isAssignedToMe;

  const selectedAssignees = new Set((task?.assignees || []).map((a) => String(a._id || a)));
  const selectedDeps = new Set((task?.dependencies || []).map((d) => String(d._id || d)));

  const availableDeps = allTasks.filter((t) => !isEdit || String(t._id) !== String(task._id));
  const defaultDeadline = task?.deadline
    ? toDateInputValue(task.deadline)
    : isEdit
    ? ''
    : toDateInputValue(new Date(Date.now() + 2 * 86400000));
  const defaultStart = task?.startDate
    ? toDateInputValue(task.startDate)
    : toDateInputValue(new Date());
  const defaultTargetDays =
    task?.targetDays !== undefined && task?.targetDays !== null ? String(task.targetDays) : '';

  const depMeta = task?.dependencyMeta;
  const intel = task?.intelligence;

  openModal({
    title: isEdit ? task.title : 'Create Task / Feature',
    subtitle: isEdit
      ? `${task.projectName || 'Project'} · Created by ${task.createdBy || 'Team'}`
      : 'Define deliverables, timeline, dependencies, and owners.',
    size: 'lg',
    bodyHtml: `
      ${
        isEdit && (depMeta?.hasUnfinishedDependencies || depMeta?.activeBlockingCount > 0 || intel?.reasons?.length)
          ? `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px;padding:12px 14px;border-radius:12px;background:var(--bg-subtle);border:1px solid var(--border-subtle);">
              ${priorityBadge(task.priority)}
              ${statusBadge(task.status)}
              ${deadlineBadge(task.deadlineMeta)}
              ${
                depMeta?.hasUnfinishedDependencies
                  ? `<span class="badge badge-warning"><i data-lucide="link-2" style="width:12px;height:12px;"></i>Waiting on ${depMeta.unfinishedDependencyCount} prerequisite(s)</span>`
                  : ''
              }
              ${
                depMeta?.activeBlockingCount > 0
                  ? `<span class="badge badge-danger"><i data-lucide="git-branch" style="width:12px;height:12px;"></i>Blocking ${depMeta.activeBlockingCount} task(s)</span>`
                  : ''
              }
              ${
                intel?.reasons?.length
                  ? `<div style="width:100%;font-size:0.8rem;color:var(--text-secondary);margin-top:4px;">
                      <strong>Priority rationale:</strong> ${escapeHtml(intel.reasons.join(' · '))}
                    </div>`
                  : ''
              }
            </div>`
          : ''
      }

      ${
        isEdit && !canEditProgress
          ? `<div class="badge badge-neutral" style="margin-bottom:14px;border-radius:10px;padding:9px 12px;white-space:normal;">
              Read-only view: Only assigned team members or the administrator can modify this task.
            </div>`
          : ''
      }

      <form id="hf-task-form" class="form-grid">
        <div class="form-grid-2">
          <div class="field">
            <label class="field-label" for="tf-title">Task / Feature Title</label>
            <input id="tf-title" class="input" type="text" required value="${escapeHtml(task?.title || '')}" ${canEditAll ? '' : 'disabled'} placeholder="e.g. Implement buyer authentication" />
          </div>
          <div class="field">
            <label class="field-label" for="tf-project">Project</label>
            <select id="tf-project" class="select" required ${canEditAll ? '' : 'disabled'}>
              ${projects
                .map(
                  (p) =>
                    `<option value="${escapeHtml(p._id)}" ${
                      String(task?.projectId || defaultProjectId) === String(p._id) ? 'selected' : ''
                    }>${escapeHtml(p.name)}</option>`
                )
                .join('')}
            </select>
          </div>
        </div>

        <div class="field">
          <label class="field-label" for="tf-desc">Detailed Description</label>
          <textarea id="tf-desc" class="textarea" ${canEditAll ? '' : 'disabled'} placeholder="Technical scope, acceptance criteria, API/UI details…">${escapeHtml(task?.description || '')}</textarea>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label class="field-label" for="tf-status">Status</label>
            <select id="tf-status" class="select" ${canEditProgress ? '' : 'disabled'}>
              ${Object.entries(TASK_STATUS_META)
                .map(
                  ([key, meta]) =>
                    `<option value="${key}" ${(task?.status || 'not_started') === key ? 'selected' : ''}>${escapeHtml(meta.label)}</option>`
                )
                .join('')}
            </select>
          </div>

          <div class="field">
            <label class="field-label" for="tf-priority">Priority</label>
            <select id="tf-priority" class="select" ${canEditAll ? '' : 'disabled'}>
              <option value="critical" ${task?.priority === 'critical' ? 'selected' : ''}>Critical</option>
              <option value="high" ${task?.priority === 'high' ? 'selected' : ''}>High</option>
              <option value="medium" ${!task || task?.priority === 'medium' ? 'selected' : ''}>Medium</option>
              <option value="low" ${task?.priority === 'low' ? 'selected' : ''}>Low</option>
            </select>
          </div>
        </div>

        <div class="field">
          <label class="field-label" for="tf-role-guide">Role Instructions / Deliverables Scope (shown to assigned member)</label>
          <input id="tf-role-guide" class="input" type="text" value="${escapeHtml(task?.roleGuidance || '')}" ${canEditAll ? '' : 'disabled'} placeholder="e.g. Build & test JWT login endpoint and connect UI state" />
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label class="field-label" for="tf-start">Start Date</label>
            <input id="tf-start" class="input" type="date" value="${defaultStart}" ${canEditAll ? '' : 'disabled'} />
          </div>
          <div class="field">
            <label class="field-label" for="tf-deadline">
              <span>Deadline (Optional)</span>
              ${
                canEditAll
                  ? `<button type="button" class="btn-ghost" id="tf-clear-dl" style="font-size:0.72rem;color:var(--accent-primary-bright);padding:0 4px;">Clear (Optional)</button>`
                  : ''
              }
            </label>
            <input id="tf-deadline" class="input" type="date" value="${defaultDeadline}" ${canEditAll ? '' : 'disabled'} />
          </div>
        </div>

        ${
          canEditAll
            ? `<div class="field">
                <span class="field-label">Or set quick target window (Over in X Days):</span>
                <div class="todo-pill-group">
                  ${[
                    { d: '0', l: 'Today' },
                    { d: '1', l: 'Over in 1d' },
                    { d: '2', l: 'Over in 2d' },
                    { d: '3', l: 'Over in 3d' },
                    { d: '5', l: 'Over in 5d' },
                    { d: '7', l: 'Over in 7d' },
                    { d: '', l: 'No Deadline' },
                  ]
                    .map(
                      (p) =>
                        `<button type="button" class="day-pill ${defaultTargetDays === p.d && p.d !== '' ? 'active' : ''}" data-tm-day="${p.d}">${p.l}</button>`
                    )
                    .join('')}
                  <input id="tf-target-days" type="hidden" value="${escapeHtml(defaultTargetDays)}" />
                </div>
              </div>`
            : `<input id="tf-target-days" type="hidden" value="${escapeHtml(defaultTargetDays)}" />`
        }

        <div class="form-grid-2">
          <div class="field">
            <label class="field-label" for="tf-est">
              Estimated Time (Hours)
              <span class="subtle" id="tf-days-hint"></span>
            </label>
            <input id="tf-est" class="input" type="number" min="0" step="0.5" value="${task?.estimatedHours ?? 4}" ${canEditAll ? '' : 'disabled'} />
          </div>
          <div class="field">
            <label class="field-label" for="tf-actual">Actual Hours Spent</label>
            <input id="tf-actual" class="input" type="number" min="0" step="0.5" value="${task?.actualHours ?? 0}" ${canEditProgress ? '' : 'disabled'} />
          </div>
        </div>

        <div class="field">
          <span class="field-label">Assigned Team Members</span>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            ${
              members.length
                ? members
                    .filter((m) => m.isActive)
                    .map(
                      (m) => `
                  <label style="display:inline-flex;align-items:center;gap:7px;padding:7px 11px;border-radius:10px;background:var(--bg-subtle);border:1px solid var(--border-subtle);cursor:${canEditAll ? 'pointer' : 'default'};font-size:0.83rem;">
                    <input type="checkbox" name="tf-assignees" value="${escapeHtml(m._id)}" ${
                        selectedAssignees.has(String(m._id)) ? 'checked' : ''
                      } ${canEditAll ? '' : 'disabled'} />
                    <span>${escapeHtml(m.fullName || m.firstName)}</span>
                    <span class="subtle" style="font-size:0.74rem;">(${escapeHtml(m.role)})</span>
                  </label>
                `
                    )
                    .join('')
                : '<span class="muted" style="font-size:0.84rem;">No active team members in this hackathon yet.</span>'
            }
          </div>
        </div>

        <div class="field">
          <span class="field-label">Prerequisites / Dependencies (Tasks that must finish first)</span>
          <div style="max-height:130px;overflow-y:auto;display:flex;flex-wrap:wrap;gap:8px;padding:8px;border-radius:10px;background:var(--bg-input);border:1px solid var(--border-subtle);">
            ${
              availableDeps.length
                ? availableDeps
                    .map(
                      (dt) => `
                  <label style="display:inline-flex;align-items:center;gap:7px;padding:5px 10px;border-radius:8px;background:var(--bg-subtle);font-size:0.8rem;cursor:${canEditAll ? 'pointer' : 'default'};">
                    <input type="checkbox" name="tf-deps" value="${escapeHtml(dt._id)}" ${
                        selectedDeps.has(String(dt._id)) ? 'checked' : ''
                      } ${canEditAll ? '' : 'disabled'} />
                    <span>${escapeHtml(dt.title)}</span>
                  </label>
                `
                    )
                    .join('')
                : '<span class="subtle" style="font-size:0.8rem;">No other tasks available as dependencies.</span>'
            }
          </div>
        </div>

        ${
          depMeta?.blockingTasks?.length
            ? `<div class="field">
                <span class="field-label">Tasks Waiting On This Task</span>
                <div style="display:flex;flex-wrap:wrap;gap:6px;">
                  ${depMeta.blockingTasks
                    .map((bt) => `<span class="badge badge-neutral">${escapeHtml(bt.title)}</span>`)
                    .join('')}
                </div>
              </div>`
            : ''
        }

        <div class="field">
          <label class="field-label" for="tf-notes">Implementation Notes</label>
          <textarea id="tf-notes" class="textarea" style="min-height:68px;" ${canEditProgress ? '' : 'disabled'} placeholder="Blockers, PR links, architecture notes…">${escapeHtml(task?.notes || '')}</textarea>
        </div>
      </form>
    `,
    footerHtml: `
      ${
        isEdit && isAdmin
          ? `<button type="button" class="btn btn-danger btn-sm" id="tf-delete" style="margin-right:auto;">
              <i data-lucide="trash-2" style="width:14px;height:14px;"></i> Delete Task
            </button>`
          : ''
      }
      <button type="button" class="btn btn-ghost" id="tf-cancel">Cancel</button>
      ${
        canEditProgress
          ? `<button type="submit" form="hf-task-form" class="btn btn-primary" id="tf-save">
              <i data-lucide="save" style="width:15px;height:15px;"></i>
              ${isEdit ? 'Save Changes' : 'Create Task'}
            </button>`
          : ''
      }
    `,
    onMount: (root) => {
      const estEl = root.querySelector('#tf-est');
      const hintEl = root.querySelector('#tf-days-hint');
      const updateDaysHint = () => {
        const hrs = Number(estEl?.value || 0);
        if (hintEl) hintEl.textContent = hrs > 0 ? `≈ ${(hrs / 8).toFixed(1)} work day(s)` : '';
      };
      updateDaysHint();
      estEl?.addEventListener('input', updateDaysHint);

      const dlEl = root.querySelector('#tf-deadline');
      const tdEl = root.querySelector('#tf-target-days');
      root.querySelectorAll('[data-tm-day]').forEach((btn) =>
        btn.addEventListener('click', () => {
          const d = btn.dataset.tmDay;
          root.querySelectorAll('[data-tm-day]').forEach((b) => b.classList.toggle('active', b === btn));
          if (tdEl) tdEl.value = d;
          if (dlEl) {
            if (d === '') {
              dlEl.value = '';
            } else {
              const dt = new Date();
              dt.setDate(dt.getDate() + Number(d));
              dlEl.value = dt.toISOString().slice(0, 10);
            }
          }
        })
      );
      root.querySelector('#tf-clear-dl')?.addEventListener('click', () => {
        if (dlEl) dlEl.value = '';
        if (tdEl) tdEl.value = '';
        root.querySelectorAll('[data-tm-day]').forEach((b) => b.classList.remove('active'));
      });

      root.querySelector('#tf-cancel')?.addEventListener('click', closeModal);

      root.querySelector('#tf-delete')?.addEventListener('click', async () => {
        if (!window.confirm(`Delete task "${task.title}"?`)) return;
        try {
          await api.delete(`/api/workspaces/${hackathonId}/tasks/${task._id}`);
          showToast('Task deleted.', 'info');
          closeModal();
          if (onSaved) await onSaved();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      root.querySelector('#hf-task-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const saveBtn = root.querySelector('#tf-save');
        if (saveBtn) saveBtn.disabled = true;

        try {
          if (isEdit && !isAdmin) {
            await api.patch(`/api/workspaces/${hackathonId}/tasks/${task._id}`, {
              status: root.querySelector('#tf-status').value,
              actualHours: Number(root.querySelector('#tf-actual').value || 0),
              notes: root.querySelector('#tf-notes').value,
            });
            showToast('Task progress updated.', 'success');
          } else {
            const assignees = Array.from(root.querySelectorAll('input[name="tf-assignees"]:checked')).map(
              (el) => el.value
            );
            const dependencies = Array.from(root.querySelectorAll('input[name="tf-deps"]:checked')).map(
              (el) => el.value
            );

            const dlVal = root.querySelector('#tf-deadline').value;
            const tdVal = root.querySelector('#tf-target-days')?.value;
            const payload = {
              title: root.querySelector('#tf-title').value.trim(),
              projectId: root.querySelector('#tf-project').value,
              description: root.querySelector('#tf-desc').value.trim(),
              roleGuidance: root.querySelector('#tf-role-guide')?.value.trim() || '',
              status: root.querySelector('#tf-status').value,
              priority: root.querySelector('#tf-priority').value,
              startDate: root.querySelector('#tf-start').value,
              deadline: dlVal || null,
              targetDays: tdVal !== '' && tdVal !== undefined ? Number(tdVal) : null,
              estimatedHours: Number(root.querySelector('#tf-est').value || 0),
              actualHours: Number(root.querySelector('#tf-actual').value || 0),
              assignees,
              dependencies,
              notes: root.querySelector('#tf-notes').value.trim(),
            };

            if (isEdit) {
              await api.patch(`/api/workspaces/${hackathonId}/tasks/${task._id}`, payload);
              showToast('Task updated successfully.', 'success');
            } else {
              await api.post(`/api/workspaces/${hackathonId}/tasks`, payload);
              showToast('Task successfully created.', 'success');
            }
          }

          closeModal();
          if (onSaved) await onSaved();
        } catch (err) {
          showToast(err.message, 'error');
          if (saveBtn) saveBtn.disabled = false;
        }
      });
    },
  });
}

export function openProjectModal({ hackathonId, project = null, members = [], onSaved }) {
  const isEdit = Boolean(project);
  const assignedSet = new Set((project?.assignedMembers || []).map((id) => String(id._id || id)));

  openModal({
    title: isEdit ? `Edit Project: ${project.name}` : 'Create New Project',
    subtitle: 'Organize features, modules, and delivery milestones inside this hackathon.',
    bodyHtml: `
      <form id="hf-project-form" class="form-grid">
        <div class="form-grid-2">
          <div class="field">
            <label class="field-label" for="pf-name">Project Name</label>
            <input id="pf-name" class="input" required value="${escapeHtml(project?.name || '')}" placeholder="e.g. SHIVAR" />
          </div>
          <div class="field">
            <label class="field-label" for="pf-cat">Category</label>
            <input id="pf-cat" class="input" value="${escapeHtml(project?.category || 'Core Platform')}" placeholder="e.g. Logistics / AI / Mobile" />
          </div>
        </div>
        <div class="field">
          <label class="field-label" for="pf-desc">Description</label>
          <textarea id="pf-desc" class="textarea" placeholder="Core architecture and objectives…">${escapeHtml(project?.description || '')}</textarea>
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label class="field-label" for="pf-start">Start Date</label>
            <input id="pf-start" class="input" type="date" value="${toDateInputValue(project?.startDate || new Date())}" />
          </div>
          <div class="field">
            <label class="field-label" for="pf-deadline">Deadline</label>
            <input id="pf-deadline" class="input" type="date" required value="${toDateInputValue(project?.deadline || new Date(Date.now() + 5 * 86400000))}" />
          </div>
        </div>
        ${
          isEdit
            ? `<div class="field">
                <label class="field-label" for="pf-status">Status</label>
                <select id="pf-status" class="select">
                  <option value="planning" ${project.status === 'planning' ? 'selected' : ''}>Planning</option>
                  <option value="active" ${project.status === 'active' ? 'selected' : ''}>Active</option>
                  <option value="on_hold" ${project.status === 'on_hold' ? 'selected' : ''}>On Hold</option>
                  <option value="completed" ${project.status === 'completed' ? 'selected' : ''}>Completed</option>
                  <option value="archived" ${project.status === 'archived' ? 'selected' : ''}>Archived</option>
                </select>
              </div>`
            : ''
        }
        <div class="field">
          <label class="field-label" for="pf-logo-file">Project Logo (PNG, JPG, WEBP — optional)</label>
          <input id="pf-logo-file" class="input" type="file" accept="image/png,image/jpeg,image/webp" style="padding:8px;" />
        </div>
        <div class="field">
          <span class="field-label">Assigned Members</span>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            ${members
              .filter((m) => m.isActive)
              .map(
                (m) => `
                <label style="display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:9px;background:var(--bg-subtle);border:1px solid var(--border-subtle);font-size:0.82rem;cursor:pointer;">
                  <input type="checkbox" name="pf-members" value="${escapeHtml(m._id)}" ${
                  assignedSet.has(String(m._id)) ? 'checked' : ''
                } />
                  <span>${escapeHtml(m.fullName || m.firstName)}</span>
                </label>
              `
              )
              .join('')}
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      ${
        isEdit
          ? `<button type="button" class="btn btn-danger btn-sm" id="pf-delete" style="margin-right:auto;">Delete Project</button>`
          : ''
      }
      <button type="button" class="btn btn-ghost" id="pf-cancel">Cancel</button>
      <button type="submit" form="hf-project-form" class="btn btn-primary" id="pf-save">
        ${isEdit ? 'Save Project' : 'Create Project'}
      </button>
    `,
    onMount: (root) => {
      root.querySelector('#pf-cancel')?.addEventListener('click', closeModal);
      root.querySelector('#pf-delete')?.addEventListener('click', async () => {
        if (!window.confirm(`Delete project "${project.name}" and all its tasks?`)) return;
        try {
          await api.delete(`/api/workspaces/${hackathonId}/projects/${project._id}`);
          showToast('Project deleted.', 'info');
          closeModal();
          if (onSaved) await onSaved();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      root.querySelector('#hf-project-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = root.querySelector('#pf-save');
        btn.disabled = true;
        try {
          const assignedMembers = Array.from(root.querySelectorAll('input[name="pf-members"]:checked')).map(
            (el) => el.value
          );
          const payload = {
            name: root.querySelector('#pf-name').value.trim(),
            category: root.querySelector('#pf-cat').value.trim(),
            description: root.querySelector('#pf-desc').value.trim(),
            startDate: root.querySelector('#pf-start').value,
            deadline: root.querySelector('#pf-deadline').value,
            assignedMembers,
            ...(isEdit ? { status: root.querySelector('#pf-status').value } : {}),
          };
          let targetProjectId = project?._id;
          if (isEdit) {
            await api.patch(`/api/workspaces/${hackathonId}/projects/${project._id}`, payload);
            showToast('Project updated.', 'success');
          } else {
            const createdProj = await api.post(`/api/workspaces/${hackathonId}/projects`, payload);
            targetProjectId = createdProj._id;
            showToast('Project created.', 'success');
          }
          const logoFile = root.querySelector('#pf-logo-file')?.files?.[0];
          if (logoFile && targetProjectId) {
            const fd = new FormData();
            fd.append('logo', logoFile);
            await api.upload(`/api/workspaces/${hackathonId}/projects/${targetProjectId}/logo`, fd, 'POST');
          }
          closeModal();
          if (onSaved) await onSaved();
        } catch (err) {
          showToast(err.message, 'error');
          btn.disabled = false;
        }
      });
    },
  });
}

/**
 * Administrator cross-hackathon Project creation modal.
 */
export function openAdminProjectModal({ hackathons = [], defaultHackathonId = '', onSaved }) {
  const activeHacks = hackathons.filter((h) => h.status !== 'archived');
  if (!activeHacks.length) {
    showToast('Create a hackathon first before adding a project.', 'warning');
    return;
  }

  const chosenHackId = defaultHackathonId || String(activeHacks[0]._id);

  openModal({
    title: 'Create Project (Admin)',
    subtitle: 'Add a project inside any active hackathon workspace.',
    bodyHtml: `
      <form id="hf-adm-proj-form" class="form-grid">
        <div class="field">
          <label class="field-label" for="apf-hack">Target Hackathon</label>
          <select id="apf-hack" class="select" required>
            ${activeHacks
              .map(
                (h) =>
                  `<option value="${escapeHtml(h._id)}" ${
                    String(h._id) === String(chosenHackId) ? 'selected' : ''
                  }>${escapeHtml(h.name)} (${escapeHtml(h.teamName)})</option>`
              )
              .join('')}
          </select>
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label class="field-label" for="apf-name">Project Name</label>
            <input id="apf-name" class="input" required placeholder="e.g. SHIVAR" />
          </div>
          <div class="field">
            <label class="field-label" for="apf-cat">Category</label>
            <input id="apf-cat" class="input" value="Core Platform" placeholder="e.g. AgriTech / AI / Web" />
          </div>
        </div>
        <div class="field">
          <label class="field-label" for="apf-desc">Description</label>
          <textarea id="apf-desc" class="textarea" placeholder="Core modules and objectives…"></textarea>
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label class="field-label" for="apf-start">Start Date</label>
            <input id="apf-start" class="input" type="date" value="${toDateInputValue(new Date())}" />
          </div>
          <div class="field">
            <label class="field-label" for="apf-dl">Deadline</label>
            <input id="apf-dl" class="input" type="date" required value="${toDateInputValue(new Date(Date.now() + 5 * 86400000))}" />
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="apf-cancel">Cancel</button>
      <button type="submit" form="hf-adm-proj-form" class="btn btn-primary" id="apf-save">Create Project</button>
    `,
    onMount: (root) => {
      root.querySelector('#apf-cancel')?.addEventListener('click', closeModal);
      root.querySelector('#hf-adm-proj-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = root.querySelector('#apf-save');
        btn.disabled = true;
        try {
          const hackId = root.querySelector('#apf-hack').value;
          await api.post(`/api/workspaces/${hackId}/projects`, {
            name: root.querySelector('#apf-name').value.trim(),
            category: root.querySelector('#apf-cat').value.trim(),
            description: root.querySelector('#apf-desc').value.trim(),
            startDate: root.querySelector('#apf-start').value,
            deadline: root.querySelector('#apf-dl').value,
          });
          showToast('Project created successfully.', 'success');
          closeModal();
          if (onSaved) await onSaved();
        } catch (err) {
          showToast(err.message, 'error');
          btn.disabled = false;
        }
      });
    },
  });
}

/**
 * Administrator cross-hackathon Task creation modal.
 * Lets admin select any hackathon, project (or quick-create one), and assign to any/all members.
 */
export function openAdminTaskModal({
  hackathons = [],
  projects = [],
  workloads = [],
  allTasks = [],
  defaultHackathonId = '',
  defaultProjectId = '',
  defaultAssigneeId = '',
  onSaved,
}) {
  const activeHacks = hackathons.filter((h) => h.status !== 'archived');
  if (!activeHacks.length) {
    showToast('Create a hackathon first before adding tasks.', 'warning');
    return;
  }

  let selectedHackId = String(defaultHackathonId || '');
  if (!selectedHackId && defaultAssigneeId) {
    const owner = workloads.find((w) => String(w.memberId) === String(defaultAssigneeId));
    if (owner) selectedHackId = String(owner.hackathonId);
  }
  if (!selectedHackId && defaultProjectId) {
    const proj = projects.find((p) => String(p._id) === String(defaultProjectId));
    if (proj) selectedHackId = String(proj.hackathonId);
  }
  if (!selectedHackId) {
    selectedHackId = String(activeHacks[0]._id);
  }

  openModal({
    title: 'Create & Assign Task (Admin)',
    subtitle: 'Assign tasks to any individual or everyone in a hackathon directly from the Command Center.',
    size: 'lg',
    bodyHtml: `
      <form id="hf-adm-task-form" class="form-grid">
        <div class="form-grid-2">
          <div class="field">
            <label class="field-label" for="atf-hack">Hackathon</label>
            <select id="atf-hack" class="select" required>
              ${activeHacks
                .map(
                  (h) =>
                    `<option value="${escapeHtml(h._id)}" ${
                      String(h._id) === selectedHackId ? 'selected' : ''
                    }>${escapeHtml(h.name)} (${escapeHtml(h.teamName)})</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="atf-project">
              <span>Project</span>
              <button type="button" class="btn-ghost" id="atf-quick-proj-btn" style="font-size:0.74rem;color:var(--accent-primary-bright);padding:0 4px;">+ Quick Project</button>
            </label>
            <select id="atf-project" class="select" required></select>
          </div>
        </div>

        <div id="atf-inline-proj-box" style="display:none;padding:12px;border-radius:12px;background:var(--bg-subtle);border:1px solid var(--border-accent);">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <input id="atf-new-proj-name" class="input" placeholder="New project name (e.g. SHIVAR)" style="flex:1;min-width:180px;min-height:36px;" />
            <button type="button" class="btn btn-primary btn-sm" id="atf-create-proj-now">Add Project</button>
          </div>
        </div>

        <div class="field">
          <label class="field-label" for="atf-title">Task / Feature Title</label>
          <input id="atf-title" class="input" required placeholder="e.g. Build real-time GPS tracking API" />
        </div>

        <div class="field">
          <label class="field-label" for="atf-role-guide">Role Instructions / Deliverables Scope (shown to assigned member)</label>
          <input id="atf-role-guide" class="input" placeholder="e.g. Build Express endpoint + Socket stream and document payload for frontend" />
        </div>

        <div class="field">
          <label class="field-label" for="atf-desc">Description</label>
          <textarea id="atf-desc" class="textarea" placeholder="Scope, acceptance criteria, and deliverables…"></textarea>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label class="field-label" for="atf-prio">Priority</label>
            <select id="atf-prio" class="select">
              <option value="critical">Critical</option>
              <option value="high" selected>High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="atf-status">Initial Status</label>
            <select id="atf-status" class="select">
              ${Object.entries(TASK_STATUS_META)
                .map(([key, meta]) => `<option value="${key}" ${key === 'not_started' ? 'selected' : ''}>${escapeHtml(meta.label)}</option>`)
                .join('')}
            </select>
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label class="field-label" for="atf-dl">
              <span>Deadline (Optional)</span>
              <button type="button" class="btn-ghost" id="atf-clear-dl" style="font-size:0.72rem;color:var(--accent-primary-bright);padding:0 4px;">Clear (Optional)</button>
            </label>
            <input id="atf-dl" class="input" type="date" value="${toDateInputValue(new Date(Date.now() + 2 * 86400000))}" />
          </div>
          <div class="field">
            <label class="field-label" for="atf-est">Estimated Time (Hours)</label>
            <input id="atf-est" class="input" type="number" min="0" step="0.5" value="4" />
          </div>
        </div>

        <div class="field">
          <span class="field-label">Quick Target Window (Over in X Days):</span>
          <div class="todo-pill-group">
            ${[
              { d: '0', l: 'Today' },
              { d: '1', l: 'Over in 1d' },
              { d: '2', l: 'Over in 2d' },
              { d: '3', l: 'Over in 3d' },
              { d: '5', l: 'Over in 5d' },
              { d: '7', l: 'Over in 7d' },
              { d: '', l: 'No Deadline' },
            ]
              .map(
                (p) =>
                  `<button type="button" class="day-pill ${p.d === '2' ? 'active' : ''}" data-atm-day="${p.d}">${p.l}</button>`
              )
              .join('')}
            <input id="atf-target-days" type="hidden" value="2" />
          </div>
        </div>

        <div class="field">
          <div class="field-label">
            <span>Assign Team Members</span>
            <button type="button" class="btn-ghost" id="atf-select-all" style="font-size:0.74rem;color:var(--accent-primary-bright);padding:0 4px;">Select Everyone</button>
          </div>
          <div id="atf-members-wrap" style="display:flex;flex-wrap:wrap;gap:8px;"></div>
        </div>

        <div class="field">
          <label class="field-label">Prerequisites / Dependencies</label>
          <div id="atf-deps-wrap" style="max-height:110px;overflow-y:auto;display:flex;flex-wrap:wrap;gap:8px;padding:8px;border-radius:10px;background:var(--bg-input);border:1px solid var(--border-subtle);"></div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="atf-cancel">Cancel</button>
      <button type="submit" form="hf-adm-task-form" class="btn btn-primary" id="atf-save">
        <i data-lucide="plus-circle" style="width:15px;height:15px;"></i>
        Create & Assign Task
      </button>
    `,
    onMount: (root) => {
      const hackSel = root.querySelector('#atf-hack');
      const projSel = root.querySelector('#atf-project');
      const membersWrap = root.querySelector('#atf-members-wrap');
      const depsWrap = root.querySelector('#atf-deps-wrap');
      const inlineBox = root.querySelector('#atf-inline-proj-box');

      let localProjects = [...projects];

      const syncHackathonFields = (preselectProjectId = defaultProjectId, preselectMemberId = defaultAssigneeId) => {
        const hId = hackSel.value;
        const hProjects = localProjects.filter((p) => String(p.hackathonId) === String(hId));
        if (hProjects.length) {
          projSel.innerHTML = hProjects
            .map(
              (p) =>
                `<option value="${escapeHtml(p._id)}" ${
                  String(p._id) === String(preselectProjectId) ? 'selected' : ''
                }>${escapeHtml(p.name)}</option>`
            )
            .join('');
          inlineBox.style.display = 'none';
        } else {
          projSel.innerHTML = `<option value="">No project yet — add one below</option>`;
          inlineBox.style.display = 'block';
        }

        const hMembers = workloads.filter(
          (w) => String(w.hackathonId) === String(hId) && w.isActive
        );
        membersWrap.innerHTML = hMembers.length
          ? hMembers
              .map(
                (m) => `
              <label style="display:inline-flex;align-items:center;gap:7px;padding:7px 11px;border-radius:10px;background:var(--bg-subtle);border:1px solid var(--border-subtle);cursor:pointer;font-size:0.83rem;">
                <input type="checkbox" name="atf-assignees" value="${escapeHtml(m.memberId)}" ${
                  String(m.memberId) === String(preselectMemberId) ? 'checked' : ''
                } />
                <span>${escapeHtml(m.fullName || m.firstName)}</span>
                <span class="subtle" style="font-size:0.74rem;">(${escapeHtml(m.role)})</span>
              </label>
            `
              )
              .join('')
          : '<span class="muted" style="font-size:0.84rem;">No active team members in this hackathon.</span>';

        const hTasks = allTasks.filter((t) => String(t.hackathonId) === String(hId));
        depsWrap.innerHTML = hTasks.length
          ? hTasks
              .map(
                (t) => `
              <label style="display:inline-flex;align-items:center;gap:7px;padding:5px 10px;border-radius:8px;background:var(--bg-subtle);font-size:0.8rem;cursor:pointer;">
                <input type="checkbox" name="atf-deps" value="${escapeHtml(t._id)}" />
                <span>${escapeHtml(t.title)}</span>
              </label>
            `
              )
              .join('')
          : '<span class="subtle" style="font-size:0.8rem;">No existing tasks in this hackathon yet.</span>';
      };

      syncHackathonFields();

      hackSel.addEventListener('change', () => syncHackathonFields('', ''));

      root.querySelector('#atf-quick-proj-btn').addEventListener('click', () => {
        inlineBox.style.display = inlineBox.style.display === 'none' ? 'block' : 'none';
      });

      root.querySelector('#atf-create-proj-now').addEventListener('click', async () => {
        const name = root.querySelector('#atf-new-proj-name').value.trim();
        if (!name) {
          showToast('Enter a project name.', 'warning');
          return;
        }
        try {
          const hId = hackSel.value;
          const hackObj = activeHacks.find((h) => String(h._id) === String(hId));
          const created = await api.post(`/api/workspaces/${hId}/projects`, {
            name,
            category: 'Primary Build',
            deadline: hackObj?.mainDeadline || new Date(Date.now() + 5 * 86400000).toISOString(),
          });
          localProjects.unshift({ ...created, hackathonId: hId });
          root.querySelector('#atf-new-proj-name').value = '';
          syncHackathonFields(created._id, '');
          showToast(`Project "${created.name}" created.`, 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      root.querySelector('#atf-select-all').addEventListener('click', () => {
        const boxes = Array.from(root.querySelectorAll('input[name="atf-assignees"]'));
        const allChecked = boxes.length > 0 && boxes.every((b) => b.checked);
        boxes.forEach((b) => {
          b.checked = !allChecked;
        });
      });

      root.querySelectorAll('[data-atm-day]').forEach((btn) =>
        btn.addEventListener('click', () => {
          const d = btn.dataset.atmDay;
          root.querySelectorAll('[data-atm-day]').forEach((b) => b.classList.toggle('active', b === btn));
          root.querySelector('#atf-target-days').value = d;
          const dlInput = root.querySelector('#atf-dl');
          if (d === '') {
            dlInput.value = '';
          } else {
            const dt = new Date();
            dt.setDate(dt.getDate() + Number(d));
            dlInput.value = dt.toISOString().slice(0, 10);
          }
        })
      );

      root.querySelector('#atf-clear-dl')?.addEventListener('click', () => {
        root.querySelector('#atf-dl').value = '';
        root.querySelector('#atf-target-days').value = '';
        root.querySelectorAll('[data-atm-day]').forEach((b) => b.classList.remove('active'));
      });

      root.querySelector('#atf-cancel')?.addEventListener('click', closeModal);

      root.querySelector('#hf-adm-task-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const hackId = hackSel.value;
        const projectId = projSel.value;
        if (!projectId) {
          showToast('Please select or quick-create a project first.', 'warning');
          return;
        }
        const saveBtn = root.querySelector('#atf-save');
        saveBtn.disabled = true;

        try {
          const assignees = Array.from(root.querySelectorAll('input[name="atf-assignees"]:checked')).map(
            (el) => el.value
          );
          const dependencies = Array.from(root.querySelectorAll('input[name="atf-deps"]:checked')).map(
            (el) => el.value
          );
          const dlVal = root.querySelector('#atf-dl').value;
          const tdVal = root.querySelector('#atf-target-days').value;
          await api.post(`/api/workspaces/${hackId}/tasks`, {
            projectId,
            title: root.querySelector('#atf-title').value.trim(),
            roleGuidance: root.querySelector('#atf-role-guide').value.trim(),
            description: root.querySelector('#atf-desc').value.trim(),
            priority: root.querySelector('#atf-prio').value,
            status: root.querySelector('#atf-status').value,
            deadline: dlVal || null,
            targetDays: tdVal !== '' ? Number(tdVal) : null,
            estimatedHours: Number(root.querySelector('#atf-est').value || 0),
            assignees,
            dependencies,
          });
          showToast('Task created and assigned!', 'success');
          closeModal();
          if (onSaved) await onSaved();
        } catch (err) {
          showToast(err.message, 'error');
          saveBtn.disabled = false;
        }
      });
    },
  });
}
