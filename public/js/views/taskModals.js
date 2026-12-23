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
    : toDateInputValue(new Date(Date.now() + 2 * 86400000));
  const defaultStart = task?.startDate
    ? toDateInputValue(task.startDate)
    : toDateInputValue(new Date());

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

        <div class="form-grid-2">
          <div class="field">
            <label class="field-label" for="tf-start">Start Date</label>
            <input id="tf-start" class="input" type="date" value="${defaultStart}" ${canEditAll ? '' : 'disabled'} />
          </div>
          <div class="field">
            <label class="field-label" for="tf-deadline">Deadline</label>
            <input id="tf-deadline" class="input" type="date" required value="${defaultDeadline}" ${canEditAll ? '' : 'disabled'} />
          </div>
        </div>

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

            const payload = {
              title: root.querySelector('#tf-title').value.trim(),
              projectId: root.querySelector('#tf-project').value,
              description: root.querySelector('#tf-desc').value.trim(),
              status: root.querySelector('#tf-status').value,
              priority: root.querySelector('#tf-priority').value,
              startDate: root.querySelector('#tf-start').value,
              deadline: root.querySelector('#tf-deadline').value,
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
          if (isEdit) {
            await api.patch(`/api/workspaces/${hackathonId}/projects/${project._id}`, payload);
            showToast('Project updated.', 'success');
          } else {
            await api.post(`/api/workspaces/${hackathonId}/projects`, payload);
            showToast('Project created.', 'success');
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
