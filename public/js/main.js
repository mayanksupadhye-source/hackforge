import { api } from './core/api.js';
import { initCommandPaletteHotkey, setCommandPaletteProvider } from './core/commandPalette.js';
import { bindSpotlightInteraction, dismissIntroSplash, initAmbientCanvas } from './core/motion.js';
import { startNotificationPolling, stopNotificationPolling } from './core/notifications.js';
import { navigate, parseRoute } from './core/router.js';
import { renderLandingView } from './views/landingView.js';
import { renderAdminLoginView, renderMemberLoginView } from './views/authViews.js';
import { renderWorkspaceView } from './views/workspaceView.js';
import { renderAdminView } from './views/adminView.js';

const appRoot = document.getElementById('app');

let currentSession = { isAdmin: false, admin: null, isMember: false, member: null };

async function refreshSession() {
  try {
    currentSession = await api.get('/api/auth/session');
  } catch {
    currentSession = { isAdmin: false, admin: null, isMember: false, member: null };
  }

  if (currentSession.isAdmin || currentSession.isMember) {
    startNotificationPolling((notif) => {
      if (notif.hackathonSlug) {
        navigate(`/h/${notif.hackathonSlug}/overview`);
      }
    });
  } else {
    stopNotificationPolling();
  }
}

async function renderCurrentRoute() {
  const route = parseRoute();

  if (route.name === 'landing') {
    setCommandPaletteProvider(() => [
      { label: 'Go to Public Discovery', group: 'Nav', icon: 'compass', run: () => navigate('/') },
      { label: 'Open Administrator Vault', group: 'Auth', icon: 'shield', run: () => navigate('/admin/login') },
    ]);
    await renderLandingView(appRoot, currentSession);
    return;
  }

  if (route.name === 'member_login') {
    await renderMemberLoginView(appRoot, route.slugOrId, refreshSession);
    return;
  }

  if (route.name === 'admin_login') {
    if (currentSession.isAdmin) {
      navigate('/admin/command-center', { replace: true });
      return;
    }
    renderAdminLoginView(appRoot, refreshSession);
    return;
  }

  if (route.name === 'admin_panel') {
    if (!currentSession.isAdmin) {
      navigate('/admin/login', { replace: true });
      return;
    }
    await renderAdminView(appRoot, {
      tab: route.tab,
      session: currentSession,
      onSessionChange: refreshSession,
    });
    return;
  }

  if (route.name === 'workspace') {
    await renderWorkspaceView(appRoot, {
      slugOrId: route.slugOrId,
      tab: route.tab,
      session: currentSession,
      onSessionChange: refreshSession,
    });
    return;
  }

  await renderLandingView(appRoot, currentSession);
}

async function boot() {
  initAmbientCanvas();
  bindSpotlightInteraction();
  initCommandPaletteHotkey();
  await refreshSession();
  await renderCurrentRoute();
  dismissIntroSplash(950);

  window.addEventListener('popstate', renderCurrentRoute);
  window.addEventListener('hf:route', renderCurrentRoute);
}

boot();
