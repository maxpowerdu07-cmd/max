// The installed app (Tauri, src-tauri/): what it does differently from the web page. Requests to the
// site server go through the app's HTTP plugin, not bound by the webview's rules on plain-HTTP
// addresses of the site network; files are saved where the person chooses, with the save dialog.
// Nothing here runs in a browser or in the claude.ai artifact.
import { isDesktop, setFetch } from './api.js';

// The app's JavaScript API (tauri.conf.json: withGlobalTauri).
const app = () => (isDesktop() && typeof window !== 'undefined' && window.__TAURI__) || null;

// Called once, before the first render.
export function setUpDesktop() {
  const t = app();
  if (t && t.http && typeof t.http.fetch === 'function') setFetch((url, init) => t.http.fetch(url, init));
}

export const canSaveFromDesktop = () => { const t = app(); return !!(t && t.core && typeof t.core.invoke === 'function'); };

// Resolves 'saved', 'declined' (dialog cancelled) or 'failed'. Never throws.
export async function saveFromDesktop(filename, data) {
  try {
    const bytes = new Uint8Array(await new Blob([data]).arrayBuffer());
    const saved = await app().core.invoke('save_file', bytes, { headers: { 'X-File-Name': encodeURIComponent(filename) } });
    return saved ? 'saved' : 'declined';
  } catch (e) { return 'failed'; }
}
