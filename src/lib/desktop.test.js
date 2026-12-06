// The installed app's bridge (desktop.js) with a stand-in for the app's JavaScript API.
import { afterEach, describe, expect, it } from 'vitest';
import { request, setFetch } from './api.js';
import { canSaveFromDesktop, saveFromDesktop, setUpDesktop } from './desktop.js';

const asApp = (api) => { globalThis.window = { __TAURI_INTERNALS__: {}, __TAURI__: api }; };

describe('installed app', () => {
  afterEach(() => {
    delete globalThis.window;
    setFetch((...args) => globalThis.fetch(...args));
  });

  it('leaves the web page as it is', () => {
    setUpDesktop();
    expect(canSaveFromDesktop()).toBe(false);
  });

  it('sends requests to the site server through the app', async () => {
    const calls = [];
    asApp({ http: { fetch: async (url, init) => { calls.push({ url, method: init.method, auth: init.headers.Authorization }); return new Response(JSON.stringify({ ok: true }), { status: 200 }); } } });
    setUpDesktop();
    const r = await request('http://192.168.1.20:8080', 'tok', 'GET', '/api/me');
    expect(r).toEqual({ ok: true });
    expect(calls).toEqual([{ url: 'http://192.168.1.20:8080/api/me', method: 'GET', auth: 'Bearer tok' }]);
  });

  it('saves a file where the person chooses', async () => {
    let call = null;
    asApp({ core: { invoke: async (cmd, body, options) => { call = { cmd, body, options }; return true; } } });
    expect(canSaveFromDesktop()).toBe(true);
    expect(await saveFromDesktop('Pointage forme 2 – été.csv', 'Nom;Heures\nÉva;7,5\n')).toBe('saved');
    expect(call.cmd).toBe('save_file');
    expect(new TextDecoder().decode(call.body)).toBe('Nom;Heures\nÉva;7,5\n');
    expect(decodeURIComponent(call.options.headers['X-File-Name'])).toBe('Pointage forme 2 – été.csv');
  });

  it('saves a Blob as it is', async () => {
    let body = null;
    asApp({ core: { invoke: async (cmd, b) => { body = b; return true; } } });
    await saveFromDesktop('site.db', new Blob([new Uint8Array([83, 81, 76, 0, 255])]));
    expect([...body]).toEqual([83, 81, 76, 0, 255]);
  });

  it('tells a cancelled dialog from a failure', async () => {
    asApp({ core: { invoke: async () => false } });
    expect(await saveFromDesktop('a.txt', 'x')).toBe('declined');
    asApp({ core: { invoke: async () => { throw new Error('disk full'); } } });
    expect(await saveFromDesktop('a.txt', 'x')).toBe('failed');
  });
});
