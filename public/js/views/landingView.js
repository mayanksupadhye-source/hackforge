import { api } from '../core/api.js';
import { navigate } from '../core/router.js';
import { animateCounters, animateHeroEntrance, animateStagger } from '../core/motion.js';
import { bindThemeToggles, renderThemeToggleHtml } from '../core/theme.js';
import {
  escapeHtml,
  formatShortDate,
  hackathonStatusBadge,
  renderBrandLogo,
  renderHackathonLogo,
  renderIcons,
  renderRingGauge,
} from '../core/ui.js';

export async function renderLandingView(root, session) {
  root.innerHTML = `
    <div class="view-animate">
      <header class="landing-nav">
        <div class="landing-nav-shell">
          <a href="/" class="brand-lockup" data-nav="/">
            ${renderBrandLogo(34)}
            <span class="brand-name">HACKFORGE</span>
            <span class="brand-tag">Command OS</span>
          </a>

          <nav class="landing-nav-links" aria-label="Landing navigation">
            <a href="#hackathons" class="landing-nav-pill">
              <i data-lucide="compass" style="width:14px;height:14px;"></i>
              Workspaces
            </a>
            <a href="#capabilities" class="landing-nav-pill">
              <i data-lucide="sparkles" style="width:14px;height:14px;"></i>
              Engine
            </a>
            <button type="button" class="landing-nav-pill" id="btn-replay-intro">
              <span class="pulse-dot"></span>
              Forge Intro
            </button>
          </nav>

          <div class="landing-nav-actions">
            ${renderThemeToggleHtml()}
            ${
              session?.isMember
                ? `<button class="btn btn-secondary btn-sm nav-hide-sm" id="btn-resume-member">
                    <i data-lucide="arrow-right-circle" style="width:15px;height:15px;"></i>
                    <span>${escapeHtml(session.member.hackathonName)}</span>
                  </button>`
                : ''
            }
            ${
              session?.isAdmin
                ? `<button class="btn btn-primary btn-sm" id="btn-go-admin-dash">
                    <i data-lucide="shield-check" style="width:15px;height:15px;"></i>
                    <span>Command Center</span>
                  </button>`
                : `<button class="btn btn-primary btn-sm" id="btn-admin-entry">
                    <i data-lucide="lock" style="width:14px;height:14px;"></i>
                    <span>Admin</span>
                  </button>`
            }
          </div>
        </div>
      </header>

      <section class="hero-section">
        <div class="container hero-layout">
          <div>
            <div class="hero-kicker">
              <span class="pulse-dot"></span>
              <span>Private Multi-Hackathon Operating System</span>
            </div>
            <h1 class="hero-title">
              Precision execution for <span class="gradient-text">every hackathon</span> you build.
            </h1>
            <p class="hero-subtitle">
              Isolated team workspaces, deterministic priority intelligence, dependency-aware roadmaps,
              and centralized command oversight — engineered for fast-moving engineering squads.
            </p>
            <div class="hero-cta-row">
              <a href="#hackathons" class="btn btn-primary btn-lg">
                <i data-lucide="compass" style="width:18px;height:18px;"></i>
                Select Hackathon Workspace
              </a>
              <button class="btn btn-secondary btn-lg" id="btn-hero-admin">
                <i data-lucide="terminal" style="width:17px;height:17px;"></i>
                ${session?.isAdmin ? 'Open Admin Command Center' : 'Administrator Vault'}
              </button>
            </div>
          </div>

          <div class="hero-telemetry spotlight-card beam-border float-gentle">
            <div class="telemetry-header">
              <div class="telemetry-dots"><span></span><span></span><span></span></div>
              <div style="display:flex;align-items:center;gap:10px;">
                <div class="eq-bars" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
                <span class="mono">HACKFORGE // ECOSYSTEM</span>
              </div>
            </div>

            <div class="orbital-forge-stage">
              <div class="orbital-ring ring-outer">
                <span class="orbital-sat sat-1" title="Hackathons"><i data-lucide="trophy" style="width:13px;height:13px;"></i></span>
                <span class="orbital-sat sat-2" title="Tasks"><i data-lucide="check-square" style="width:13px;height:13px;"></i></span>
              </div>
              <div class="orbital-ring ring-inner">
                <span class="orbital-sat sat-3" title="Teams"><i data-lucide="users" style="width:13px;height:13px;"></i></span>
                <span class="orbital-sat sat-4" title="Launches"><i data-lucide="rocket" style="width:13px;height:13px;"></i></span>
              </div>
              <div class="orbital-center-emblem">
                <img src="/assets/logo.png" alt="HACKFORGE Emblem" class="orbital-center-img" />
              </div>
            </div>

            <div style="text-align:center;margin-bottom:14px;">
              <div style="font-family:var(--font-display);font-weight:800;font-size:1.08rem;letter-spacing:0.1em;">HACKFORGE</div>
              <div class="mono" style="font-size:0.68rem;letter-spacing:0.2em;color:var(--accent-gold);margin-top:2px;">PLAN &bull; TRACK &bull; CONQUER</div>
            </div>

            <div class="telemetry-stack" id="hero-telemetry-rows">
              <div class="telemetry-row">
                <span class="badge badge-accent"><i data-lucide="layers" style="width:12px;height:12px;"></i>Active Arenas</span>
                <strong class="mono" style="font-size:1.1rem;" id="hero-stat-total">—</strong>
              </div>
              <div class="telemetry-row">
                <span class="badge badge-success"><i data-lucide="shield" style="width:12px;height:12px;"></i>Isolation Mode</span>
                <span class="mono muted">Per-Hackathon Auth</span>
              </div>
              <div class="telemetry-row">
                <span class="badge badge-cyan"><i data-lucide="git-branch" style="width:12px;height:12px;"></i>Task Engine</span>
                <span class="mono muted">Sprint + DAG Ready</span>
              </div>
            </div>
          </div>
        </div>

        <div class="container">
          <div class="bento-showcase" id="capabilities">
            <div class="bento-tile spotlight-card stagger-target" style="--stagger-i:0;">
              <div class="bento-icon-chip"><i data-lucide="list-checks" style="width:18px;height:18px;"></i></div>
              <h3 style="font-size:1rem;">Dynamic Sprint To-Do Forge</h3>
              <p class="muted" style="font-size:0.84rem;line-height:1.5;">
                Create single or batch tasks with custom day targets (Today, 1d, 3d, or Optional) independent of your main hackathon deadline.
              </p>
            </div>
            <div class="bento-tile spotlight-card stagger-target" style="--stagger-i:1;">
              <div class="bento-icon-chip"><i data-lucide="user-check" style="width:18px;height:18px;"></i></div>
              <h3 style="font-size:1rem;">Role-Briefed Ownership</h3>
              <p class="muted" style="font-size:0.84rem;line-height:1.5;">
                Assign tasks to one or every team member with explicit role instructions so everyone knows exactly what to deliver next.
              </p>
            </div>
            <div class="bento-tile spotlight-card stagger-target" style="--stagger-i:2;">
              <div class="bento-icon-chip"><i data-lucide="radar" style="width:18px;height:18px;"></i></div>
              <h3 style="font-size:1rem;">Live Countdown & Health Radar</h3>
              <p class="muted" style="font-size:0.84rem;line-height:1.5;">
                Track real-time task countdowns, blocked DAG prerequisites, workload balance, and encrypted member access across every arena.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section class="discovery-section" id="hackathons">
        <div class="container">
          <div class="section-header-row">
            <div>
              <h2 style="font-size:1.65rem;font-weight:800;">Available Hackathons</h2>
              <p class="muted" style="font-size:0.92rem;margin-top:4px;">
                Select your hackathon to enter its dedicated team authentication portal.
              </p>
            </div>
            <div style="display:flex;align-items:center;gap:10px;width:min(320px,100%);">
              <input
                type="search"
                id="landing-search"
                class="input"
                placeholder="Filter by hackathon, college, or team…"
                style="min-height:40px;"
              />
            </div>
          </div>

          <div id="landing-hackathon-grid" class="hackathon-grid">
            ${Array.from({ length: 3 })
              .map(
                () => `
              <div class="surface-card" style="padding:22px;height:220px;">
                <div class="skeleton" style="width:48px;height:48px;margin-bottom:14px;"></div>
                <div class="skeleton" style="width:65%;height:20px;margin-bottom:10px;"></div>
                <div class="skeleton" style="width:90%;height:14px;margin-bottom:8px;"></div>
                <div class="skeleton" style="width:45%;height:14px;"></div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      </section>
    </div>
  `;

  renderIcons();
  bindThemeToggles(root);
  animateHeroEntrance(root);

  root.querySelector('#btn-admin-entry')?.addEventListener('click', () => navigate('/admin/login'));
  root.querySelector('#btn-replay-intro')?.addEventListener('click', () => {
    window.location.reload();
  });
  root.querySelector('#btn-go-admin-dash')?.addEventListener('click', () =>
    navigate('/admin/command-center')
  );
  root.querySelector('#btn-hero-admin')?.addEventListener('click', () =>
    navigate(session?.isAdmin ? '/admin/command-center' : '/admin/login')
  );
  root.querySelector('#btn-resume-member')?.addEventListener('click', () => {
    if (session?.member?.hackathonSlug) {
      navigate(`/h/${session.member.hackathonSlug}/overview`);
    }
  });

  let allHackathons = [];
  try {
    allHackathons = await api.get('/api/public/hackathons');
  } catch (err) {
    const grid = document.getElementById('landing-hackathon-grid');
    if (grid) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1;">
          <div class="empty-icon"><i data-lucide="wifi-off"></i></div>
          <h3>Unable to load hackathons</h3>
          <p class="muted">${escapeHtml(err.message)}</p>
        </div>
      `;
      renderIcons();
    }
    return;
  }

  const statTotal = document.getElementById('hero-stat-total');
  if (statTotal) {
    statTotal.dataset.countTo = String(allHackathons.length);
    statTotal.textContent = String(allHackathons.length);
    animateCounters(root);
  }

  const renderGrid = (query = '') => {
    const grid = document.getElementById('landing-hackathon-grid');
    if (!grid) return;

    const q = query.trim().toLowerCase();
    const filtered = !q
      ? allHackathons
      : allHackathons.filter((h) =>
          [h.name, h.college, h.city, h.teamName, h.ideaTitle]
            .filter(Boolean)
            .some((v) => v.toLowerCase().includes(q))
        );

    if (!filtered.length) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1;">
          <div class="empty-icon"><i data-lucide="sparkles"></i></div>
          <h3>${allHackathons.length ? 'No matching hackathons' : 'No hackathons provisioned yet'}</h3>
          <p class="muted" style="max-width:44ch;">
            ${
              allHackathons.length
                ? 'Try a different hackathon name, college, or team keyword.'
                : 'The administrator has not opened any public hackathon workspaces yet. Sign in to the Administrator Vault to create the first workspace.'
            }
          </p>
          ${
            !allHackathons.length
              ? `<button class="btn btn-primary btn-sm" id="empty-admin-cta">Open Administrator Vault</button>`
              : ''
          }
        </div>
      `;
      renderIcons();
      grid.querySelector('#empty-admin-cta')?.addEventListener('click', () =>
        navigate('/admin/login')
      );
      return;
    }

    grid.innerHTML = filtered
      .map(
        (h, i) => `
      <article class="surface-card spotlight-card hack-card stagger-target" style="--stagger-i:${i};" data-open-hack="${escapeHtml(h.slug)}">
        <div class="hack-card-top">
          <div class="hack-card-identity">
            ${renderHackathonLogo(h, 52)}
            <div style="min-width:0;">
              <h3 class="hack-card-title">${escapeHtml(h.name)}</h3>
              <div class="hack-card-meta" style="margin-top:4px;">
                <span><i data-lucide="building-2" style="width:13px;height:13px;"></i>${escapeHtml(h.college)}${h.city ? `, ${escapeHtml(h.city)}` : ''}</span>
              </div>
            </div>
          </div>
          ${hackathonStatusBadge(h.status)}
        </div>

        ${
          h.ideaTitle
            ? `<div class="hack-card-idea">
                <div class="subtle" style="font-size:0.7rem;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:3px;">
                  Team ${escapeHtml(h.teamName)}
                </div>
                <div style="font-weight:600;font-size:0.93rem;">${escapeHtml(h.ideaTitle)}</div>
              </div>`
            : `<div class="hack-card-meta">
                <span><i data-lucide="users" style="width:13px;height:13px;"></i>Team ${escapeHtml(h.teamName)}</span>
              </div>`
        }

        <div class="hack-card-footer">
          <div style="display:flex;align-items:center;gap:14px;font-size:0.8rem;color:var(--text-secondary);">
            ${
              h.memberCount !== null
                ? `<span style="display:inline-flex;align-items:center;gap:5px;white-space:nowrap;"><i data-lucide="users" style="width:14px;height:14px;"></i>${h.memberCount} members</span>`
                : ''
            }
            <span style="display:inline-flex;align-items:center;gap:5px;white-space:nowrap;"><i data-lucide="calendar" style="width:14px;height:14px;"></i>${escapeHtml(formatShortDate(h.mainDeadline))}</span>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            ${h.progress !== null ? renderRingGauge(h.progress, 42, 4) : ''}
            <span class="btn btn-secondary btn-sm">
              Enter <i data-lucide="arrow-right" style="width:14px;height:14px;"></i>
            </span>
          </div>
        </div>
      </article>
    `
      )
      .join('');

    renderIcons();
    animateStagger(grid, '.stagger-target');

    grid.querySelectorAll('[data-open-hack]').forEach((card) => {
      card.addEventListener('click', () => {
        const slug = card.dataset.openHack;
        if (session?.isAdmin || (session?.isMember && session.member?.hackathonSlug === slug)) {
          navigate(`/h/${slug}/overview`);
        } else {
          navigate(`/h/${slug}/login`);
        }
      });
    });
  };

  renderGrid();
  document.getElementById('landing-search')?.addEventListener('input', (e) => {
    renderGrid(e.target.value);
  });
}
