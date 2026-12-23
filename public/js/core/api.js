const API_BASE = (window.HACKFORGE_API_BASE || '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message, status, code, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(path, { method = 'GET', body = null, isFormData = false } = {}) {
  const headers = {};
  let payload = body;

  if (body && !isFormData) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      credentials: 'include',
      body: payload,
    });
  } catch {
    throw new ApiError(
      'Unable to reach the HACKFORGE server. Check your connection and try again.',
      0,
      'NETWORK_ERROR'
    );
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok || (data && data.success === false)) {
    const msg = data?.error?.message || `Request failed (${response.status})`;
    const code = data?.error?.code || 'REQUEST_FAILED';
    throw new ApiError(msg, response.status, code, data?.error?.details);
  }

  return data?.data !== undefined ? data.data : data;
}

export const api = {
  get: (path) => request(path, { method: 'GET' }),
  post: (path, body) => request(path, { method: 'POST', body }),
  patch: (path, body) => request(path, { method: 'PATCH', body }),
  delete: (path, body) => request(path, { method: 'DELETE', body }),
  upload: (path, formData, method = 'POST') =>
    request(path, { method, body: formData, isFormData: true }),
};
