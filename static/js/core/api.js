// Talking to the house.

async function call(url, options) {
  try {
    const r = await fetch(url, { credentials: 'same-origin', ...options });
    if (r.status === 401) { location.href = '/login'; return new Promise(() => {}); }
    return await r.json();
  } catch (err) {
    if (err.name === 'AbortError') return { ok: false, aborted: true };
    return { ok: false, offline: true, error: "Can't reach the casino. Is the server still running?" };
  }
}
export const get = (url, options) => call(url, options);
export const post = (url, data = {}) =>
  call(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
