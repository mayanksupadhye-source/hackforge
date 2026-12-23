export function navigate(path, { replace = false } = {}) {
  if (window.location.pathname + window.location.search === path) return;
  if (replace) {
    window.history.replaceState({}, '', path);
  } else {
    window.history.pushState({}, '', path);
  }
  window.dispatchEvent(new CustomEvent('hf:route'));
}

export function parseRoute(pathname = window.location.pathname) {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const parts = clean.split('/').filter(Boolean);

  if (parts.length === 0) {
    return { name: 'landing' };
  }

  if (parts[0] === 'admin') {
    if (parts[1] === 'login') return { name: 'admin_login' };
    return { name: 'admin_panel', tab: parts[1] || 'command-center' };
  }

  if (parts[0] === 'h' && parts[1]) {
    const slugOrId = parts[1];
    if (parts[2] === 'login') {
      return { name: 'member_login', slugOrId };
    }
    return { name: 'workspace', slugOrId, tab: parts[2] || 'overview' };
  }

  return { name: 'landing' };
}
