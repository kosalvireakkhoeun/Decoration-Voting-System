export async function api(path, { method = 'GET', body, token, timeout = 45_000 } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method, headers: {
        ...(body !== undefined && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(timeout)
    });
  } catch { throw new Error('Could not reach the server. Check your connection and try again.'); }
  if (response.status === 204) return;
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) throw Object.assign(new Error(data?.message || 'The server returned an unexpected response. Please try again.'), { status: response.status, code: data?.code });
  return data;
}
