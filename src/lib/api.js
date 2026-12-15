// Talking to the site server. The address is empty when the app is served by the server itself; in
// the installed app it is the one typed at first launch.

export class ApiError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

// The installed app may swap in its own fetch (one that is not bound by the web page's rules).
let fetcher = (...args) => globalThis.fetch(...args);
export function setFetch(fn) { fetcher = fn; }

export const isDesktop = () => typeof window !== 'undefined' && !!window.__TAURI_INTERNALS__;

// One JSON request. Network failures come back as ApiError(0, 'network').
export async function request(base, token, method, path, body, { timeout = 20000, raw, headers, signal } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  const stop = () => ctl.abort();
  if (signal) signal.addEventListener('abort', stop);
  try {
    const h = { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers };
    if (body !== undefined && !raw) h['Content-Type'] = 'application/json';
    let res;
    try { res = await fetcher(base + path, { method, headers: h, body: raw || (body === undefined ? undefined : JSON.stringify(body)), signal: ctl.signal }); }
    catch (e) { throw new ApiError(0, 'network'); }
    let data = null;
    try { const text = await res.text(); data = text ? JSON.parse(text) : null; } catch (e) {}
    if (!res.ok) throw new ApiError(res.status, (data && data.error) || 'http-' + res.status);
    return data;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', stop);
  }
}

// Whether a DryDock Safety server answers at this address. Resolves its health record or throws.
export async function health(base, timeout = 5000) {
  const h = await request(base, null, 'GET', '/api/health', undefined, { timeout });
  if (!h || h.app !== 'drydock-safety') throw new ApiError(0, 'not-a-server');
  return h;
}

// Cleans what a person types as the server address: http://192.168.1.20:8080, server.local:8080…
export function cleanAddress(v) {
  let s = String(v || '').trim().replace(/\/+$/, '');
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  try { const u = new URL(s); return u.origin; } catch (e) { return ''; }
}

// ---------- what stays on this device ----------
const SESSION_KEY = 'dd_session_v1';
const SERVER_KEY = 'dd_server_v1';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
// { base, token, me, site }
export const loadSession = () => { const s = read(SESSION_KEY); return s && typeof s.token === 'string' && s.me ? s : null; };
export const saveSession = (s) => write(SESSION_KEY, s);
// Address of the site server, for the installed app.
export const loadServer = () => { const v = read(SERVER_KEY); return typeof v === 'string' ? v : null; };
export const saveServer = (v) => write(SERVER_KEY, v || null);

// ---------- permit and gas test images ----------
function dataUrlToBlob(url) {
  const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(url);
  if (!m) throw new ApiError(0, 'not-an-image');
  const bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1] });
}
const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(new ApiError(0, 'read'));
  r.readAsDataURL(blob);
});

// Sends an image to the server. Resolves the key that the vessel stores.
export async function uploadImage(base, token, dataUrl, name, shipId) {
  const blob = dataUrlToBlob(dataUrl);
  const r = await request(base, token, 'POST', '/api/files', undefined, {
    raw: blob, timeout: 60000,
    headers: { 'Content-Type': blob.type, 'X-File-Name': encodeURIComponent(name || ''), ...(shipId ? { 'X-Ship-Id': shipId } : {}) },
  });
  return r.key;
}

// Fetches a stored image as a data URL, ready for an <img>.
export async function fetchImage(base, token, key) {
  let res;
  try { res = await fetcher(base + '/api/files/' + encodeURIComponent(key), { headers: { Authorization: 'Bearer ' + token } }); }
  catch (e) { throw new ApiError(0, 'network'); }
  if (!res.ok) throw new ApiError(res.status, 'file');
  return blobToDataUrl(await res.blob());
}

// Fetches the database copy for the administrator's own backups, as a Blob.
export async function fetchBackup(base, token) {
  let res;
  try { res = await fetcher(base + '/api/backup', { headers: { Authorization: 'Bearer ' + token } }); }
  catch (e) { throw new ApiError(0, 'network'); }
  if (!res.ok) throw new ApiError(res.status, 'backup');
  return res.blob();
}
