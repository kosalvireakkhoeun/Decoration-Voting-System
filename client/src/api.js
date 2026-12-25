const baseUrl = import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, '');
export function apiUrl(path) {
  if (!baseUrl) throw new Error('VITE_API_BASE_URL must be set to the API origin.');
  return `${baseUrl}/api${path}`;
}

export async function api(path, { method = 'GET', body, token, timeout = 45_000, signal, withHeaders = false } = {}) {
  const url = apiUrl(path);
  const timeoutSignal = AbortSignal.timeout(timeout);
  let response;
  try {
    response = await fetch(url, {
      method, credentials: 'omit', headers: {
        ...(body !== undefined && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal
    });
  } catch { throw new Error('Could not reach the server. Check your connection and try again.'); }
  if (response.status === 204) return;
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) throw Object.assign(new Error(data?.message || 'The server returned an unexpected response. Please try again.'), { status: response.status, code: data?.code });
  return withHeaders ? { data, headers: response.headers } : data;
}
