import { api } from '../core/api.js';
import { navigate } from '../core/router.js';
import { animateUnlockPulse } from '../core/motion.js';
import { bindThemeToggles, renderThemeToggleHtml } from '../core/theme.js';
import {
  escapeHtml,
  hackathonStatusBadge,
  renderHackathonLogo,
  renderIcons,
  showToast,
} from '../core/ui.js';

export async function renderMemberLoginView(root, slugOrId, onAuthenticated) {
  root.innerHTML = `
    <div class="auth-page view-animate">
      <div class="auth-back-bar">
        <button class="btn btn-ghost btn-sm" id="back-to-hackathons">
          <i data-lucide="arrow-left" style="width:15px;height:15px;"></i>
          Back to Hackathons
        </button>
        <div style="display:flex;align-items:center;gap:10px;">
          ${renderThemeToggleHtml({ compact: true })}
          <span class="brand-lockup" style="font-size:0.9rem;">
            <span class="brand-mark" style="width:28px;height:28px;font-size:0.75rem;">HF</span>
            <span class="brand-name" style="font-size:0.9rem;">HACKFORGE</span>
          </span>
        </div>
      </div>
      <div class="auth-vault-card" id="member-login-card">
        <div class="skeleton" style="height:240px;"></div>
      </div>
    </div>
  `;
  renderIcons();
  bindThemeToggles(root);
  root.querySelector('#back-to-hackathons').addEventListener('click', () => navigate('/'));

  let hackathon;
  try {
    hackathon = await api.get(`/api/public/hackathons/${encodeURIComponent(slugOrId)}`);
  } catch (err) {
    const card = document.getElementById('member-login-card');
    card.innerHTML = `
      <div class="empty-state" style="border:none;padding:18px 8px;">
        <div class="empty-icon"><i data-lucide="alert-triangle"></i></div>
        <h3>Hackathon Unavailable</h3>
        <p class="muted">${escapeHtml(err.message)}</p>
        <button class="btn btn-primary btn-sm" id="err-back-home">Return to Discovery</button>
      </div>
    `;
    renderIcons();
    card.querySelector('#err-back-home').addEventListener('click', () => navigate('/'));
    return;
  }

  const card = document.getElementById('member-login-card');
  card.innerHTML = `
    <div style="display:flex;align-items:center;gap:14px;margin-bottom:20px;">
      ${renderHackathonLogo(hackathon, 56)}
      <div style="min-width:0;flex:1;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <h1 style="font-size:1.3rem;font-weight:800;">${escapeHtml(hackathon.name)}</h1>
          ${hackathonStatusBadge(hackathon.status)}
        </div>
        <p class="muted" style="font-size:0.84rem;margin-top:3px;">
          ${escapeHtml(hackathon.college)} · Team ${escapeHtml(hackathon.teamName)}
        </p>
      </div>
    </div>

    <div style="padding:12px 14px;border-radius:12px;background:rgba(99,102,241,0.08);border:1px solid rgba(99,102,241,0.22);margin-bottom:22px;font-size:0.82rem;color:var(--text-secondary);">
      Enter your normalized first name and the permanent access code issued for this hackathon.
    </div>

    <form id="member-login-form" class="form-grid" novalidate>
      <div class="field">
        <label class="field-label" for="ml-firstname">
          First Name
          <span class="subtle" style="font-weight:400;">lowercase identifier</span>
        </label>
        <input
          id="ml-firstname"
          class="input"
          type="text"
          autocomplete="username"
          placeholder="e.g. sarthak"
          required
        />
      </div>

      <div class="field">
        <label class="field-label" for="ml-code">Access Code</label>
        <div class="password-input-wrap">
          <input
            id="ml-code"
            class="input mono"
            type="password"
            autocomplete="current-password"
            placeholder="e.g. TF-8XK92Q"
            style="padding-right:44px;text-transform:uppercase;letter-spacing:0.06em;"
            required
          />
          <button type="button" class="password-toggle-btn" id="ml-toggle-code" aria-label="Toggle access code visibility">
            <i data-lucide="eye" style="width:16px;height:16px;"></i>
          </button>
        </div>
      </div>

      <div id="ml-error" class="badge badge-danger" style="display:none;border-radius:10px;padding:9px 12px;white-space:normal;"></div>

      <button type="submit" class="btn btn-primary btn-lg" id="ml-submit" style="width:100%;margin-top:4px;">
        <i data-lucide="log-in" style="width:18px;height:18px;"></i>
        Enter Workspace
      </button>
    </form>
  `;
  renderIcons();

  const codeInput = document.getElementById('ml-code');
  document.getElementById('ml-toggle-code').addEventListener('click', () => {
    codeInput.type = codeInput.type === 'password' ? 'text' : 'password';
  });

  document.getElementById('member-login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const firstName = document.getElementById('ml-firstname').value.trim().toLowerCase();
    const accessCode = codeInput.value.trim().toUpperCase();
    const errEl = document.getElementById('ml-error');
    const submitBtn = document.getElementById('ml-submit');

    errEl.style.display = 'none';
    if (!firstName || !accessCode) {
      errEl.textContent = 'Please enter both your first name and access code.';
      errEl.style.display = 'flex';
      card.classList.remove('shake-error');
      void card.offsetWidth;
      card.classList.add('shake-error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.innerHTML = 'Verifying credentials…';

    try {
      await api.post('/api/auth/member/login', {
        hackathonId: hackathon._id,
        firstName,
        accessCode,
      });
      animateUnlockPulse(card);
      showToast(`Welcome to ${hackathon.name}.`, 'success');
      await onAuthenticated();
      navigate(`/h/${hackathon.slug}/overview`, { replace: true });
    } catch (err) {
      errEl.textContent = err.message;
      errEl.style.display = 'flex';
      card.classList.remove('shake-error');
      void card.offsetWidth;
      card.classList.add('shake-error');
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<i data-lucide="log-in" style="width:18px;height:18px;"></i> Enter Workspace`;
      renderIcons();
    }
  });
}

export function renderAdminLoginView(root, onAuthenticated) {
  root.innerHTML = `
    <div class="auth-page view-animate">
      <div class="auth-back-bar">
        <button class="btn btn-ghost btn-sm" id="admin-back-home">
          <i data-lucide="arrow-left" style="width:15px;height:15px;"></i>
          Public Discovery
        </button>
        <div style="display:flex;align-items:center;gap:8px;">
          ${renderThemeToggleHtml({ compact: true })}
          <span class="badge badge-accent">Restricted Vault</span>
        </div>
      </div>

      <div class="auth-vault-card admin-vault beam-border" id="admin-vault-card">
        <div class="admin-radar-ring">
          <i data-lucide="shield-check" style="width:26px;height:26px;color:var(--accent-primary-bright);"></i>
        </div>

        <div style="text-align:center;margin-bottom:24px;">
          <h1 style="font-size:1.45rem;font-weight:800;">Administrator Command Vault</h1>
          <p class="muted" style="font-size:0.86rem;margin-top:6px;">
            Single-operator authorization for cross-hackathon control and credential issuance.
          </p>
        </div>

        <form id="admin-login-form" class="form-grid" novalidate>
          <div class="field">
            <label class="field-label" for="al-username">Administrator Identity</label>
            <input
              id="al-username"
              class="input"
              type="text"
              autocomplete="username"
              placeholder="Enter administrator identity"
              required
            />
          </div>

          <div class="field">
            <label class="field-label" for="al-password">Master Passphrase</label>
            <div class="password-input-wrap">
              <input
                id="al-password"
                class="input"
                type="password"
                autocomplete="current-password"
                placeholder="Enter master passphrase"
                style="padding-right:44px;"
                required
              />
              <button type="button" class="password-toggle-btn" id="al-toggle-pw" aria-label="Toggle password visibility">
                <i data-lucide="eye" style="width:16px;height:16px;"></i>
              </button>
            </div>
          </div>

          <div id="al-error" class="badge badge-danger" style="display:none;border-radius:10px;padding:9px 12px;white-space:normal;"></div>

          <button type="submit" class="btn btn-primary btn-lg" id="al-submit" style="width:100%;margin-top:6px;">
            <i data-lucide="key-round" style="width:18px;height:18px;"></i>
            Authenticate Command Center
          </button>
        </form>
      </div>
    </div>
  `;
  renderIcons();
  bindThemeToggles(root);

  root.querySelector('#admin-back-home').addEventListener('click', () => navigate('/'));
  const pwInput = document.getElementById('al-password');
  document.getElementById('al-toggle-pw').addEventListener('click', () => {
    pwInput.type = pwInput.type === 'password' ? 'text' : 'password';
  });

  const card = document.getElementById('admin-vault-card');
  document.getElementById('admin-login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('al-username').value.trim();
    const password = pwInput.value;
    const errEl = document.getElementById('al-error');
    const submitBtn = document.getElementById('al-submit');

    errEl.style.display = 'none';
    if (!username || !password) {
      errEl.textContent = 'Administrator identity and passphrase are required.';
      errEl.style.display = 'flex';
      card.classList.remove('shake-error');
      void card.offsetWidth;
      card.classList.add('shake-error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Verifying hash…';

    try {
      await api.post('/api/auth/admin/login', { username, password });
      animateUnlockPulse(card);
      showToast('Administrator session authenticated.', 'success');
      await onAuthenticated();
      navigate('/admin/command-center', { replace: true });
    } catch (err) {
      errEl.textContent = err.message;
      errEl.style.display = 'flex';
      card.classList.remove('shake-error');
      void card.offsetWidth;
      card.classList.add('shake-error');
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<i data-lucide="key-round" style="width:18px;height:18px;"></i> Authenticate Command Center`;
      renderIcons();
    }
  });
}
