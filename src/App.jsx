import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookText, ChevronsUpDown, ClipboardList, Coins, DatabaseBackup, Ellipsis, HardHat, KeyRound, LayoutDashboard, Lock, LockOpen, LogIn, LogOut, Map as MapIcon, Pencil, Plus, RotateCcw, Ship as ShipIcon, Trash2, UserCog, UserRound, Users } from 'lucide-react';
import { AppCtx } from './lib/ctx.js';
import { fmtDate, fmtTime, mkTx, toLocalInput } from './lib/i18n.js';
import { AI_FALLBACK, COORD_CODE, HAZARDS, PENDING_KEY, PRESENCE_KEY, SHARED_KEY, analyze, makeAtalante, makeBlankShip, makeExampleShip, normalize, timesheetLines, uid } from './lib/model.js';
import { ActionError, applyAction, findZone, may, newActionId } from './lib/actions.js';
import { ApiError, fetchBackup, fetchImage, health, isDesktop, loadServer, loadSession, request, saveServer, saveSession, uploadImage } from './lib/api.js';
import { createLink } from './lib/sync.js';
import { kvGet, kvSet } from './lib/idb.js';
import { analysePlan, prefersReducedMotion, readImage, saveFile, warmCapabilities } from './lib/platform.js';
import { BrandMark, ConfirmSheet, Menu, MenuItem, MenuLabel, MenuSep, Segmented } from './components/ui.jsx';
import Intro from './components/Intro.jsx';
import AlarmBar from './components/AlarmBar.jsx';
import Gate from './components/Gate.jsx';
import { AccountsSheet, JournalSheet, PasswordSheet, roleName } from './components/Admin.jsx';
import { AiSheet, DeckSheet, DocSheet, LoginSheet, RentalSheet, ReportSheet, VesselSheet } from './components/Sheets.jsx';
import Overview from './views/Overview.jsx';
import PlanView from './views/Plan.jsx';
import Works from './views/Works.jsx';
import Crew from './views/Crew.jsx';
import Costs from './views/Costs.jsx';

const HOUR = 3600000;
const TABS = [
  { key: 'overview', fr: 'Aperçu', en: 'Summary', Icon: LayoutDashboard },
  { key: 'plan', fr: 'Plan', en: 'Plan', Icon: MapIcon },
  { key: 'works', fr: 'Travaux', en: 'Works', Icon: HardHat },
  { key: 'crew', fr: 'Équipe', en: 'Crew', Icon: Users },
  { key: 'costs', fr: 'Coûts', en: 'Costs', Icon: Coins },
];
const TAB_KEYS = TABS.map((t) => t.key);
const LANG_KEY = 'dd_lang';
const STALE_DEMO = 6 * HOUR;
// The single-file build published on claude.ai has no server behind it: it is always the demo.
const ARTIFACT = import.meta.env.MODE === 'artifact';
const LANGS = [{ value: 'bi', label: 'FR', title: 'Français, consignes de sécurité aussi en anglais' }, { value: 'en', label: 'EN', title: 'English' }, { value: 'bg', label: 'БГ', title: 'Български' }];

const readHash = () => { try { const h = window.location.hash.slice(1); return TAB_KEYS.includes(h) ? h : 'overview'; } catch (e) { return 'overview'; } };
const readLang = () => { try { const v = localStorage.getItem(LANG_KEY); if (v === 'bi' || v === 'en' || v === 'bg') return v; } catch (e) {} return 'bi'; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const slug = (s) => (s || 'navire').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'navire';

// Why a change was not made, for the person who tried to make it.
function errorText(code, tx) {
  if (code === 'offline') return tx('Hors ligne : seuls les tests de gaz s’enregistrent. Réessayez au retour du réseau.', 'Offline: only gas tests can be recorded. Try again when the network is back.');
  if (code === 'forbidden') return tx('Votre compte ne permet pas cette modification.', 'Your account cannot make this change.');
  if (code === 'not-found') return tx('Modification annulée : l’élément a été supprimé entre-temps.', 'Change cancelled: the item was deleted in the meantime.');
  if (code === 'exists') return tx('Déjà enregistré.', 'Already recorded.');
  if (code === 'last-ship') return tx('Le chantier garde au moins un navire.', 'The site keeps at least one vessel.');
  if (code === 'last-deck') return tx('Un navire garde au moins un pont.', 'A vessel keeps at least one deck.');
  return tx('Modification refusée.', 'Change refused.');
}

export default function App() {
  const [ships, setShips] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [deckId, setDeckIdState] = useState(null);
  const [zoneId, setZoneId] = useState(null);
  const [tab, setTabState] = useState(readHash);
  const [planMode, setPlanMode] = useState('2d');
  const [loaded, setLoaded] = useState(false);
  // 'boot' until we know whether a site server answers, then 'server', or 'demo': no server, the data
  // stays in this browser and a shared code unlocks the coordination.
  const [mode, setMode] = useState('boot');
  // Screen shown instead of the app: loading, connecting, first set-up, sign-in, server unreachable.
  const [gate, setGate] = useState({ kind: 'wait' });
  const [session, setSession] = useState(null);
  const [presence, setPresence] = useState([]);
  const [linkStatus, setLinkStatus] = useState('connecting');
  const [waiting, setWaiting] = useState(0);
  const [role, setRole] = useState('viewer');
  const [lang, setLangState] = useState(readLang);
  const [online, setOnline] = useState(1);
  const [synced, setSynced] = useState(false);
  const [simOffline, setSimOffline] = useState(false);
  const [netOnline, setNetOnline] = useState(true);
  const [pending, setPending] = useState([]);
  const [tick, setTick] = useState(0);
  const [intro, setIntro] = useState(true);
  const [introOut, setIntroOut] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [menu, setMenu] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [toast, setToast] = useState(null);

  const tx = useMemo(() => mkTx(lang), [lang]);
  const server = mode === 'server';
  // Who makes the changes: the signed-in account, or in the demo the coordination code (or nobody).
  const user = server && session ? session.me : { id: 'demo', name: '', role: role === 'coordinator' ? 'coordinator' : 'guest', company: '' };
  const connected = server ? netOnline && linkStatus === 'online' : netOnline && !simOffline;
  // What this person may do here and now. Without network a site account keeps one thing: gas tests,
  // which wait on the device and go out when the network returns.
  const can = (type, zone) => may(user, type, zone) && (!server || connected || type === 'check.add');
  const canEdit = can('ship.update');

  const myId = useRef(null); if (!myId.current) myId.current = uid();
  const knownRev = useRef(0);
  const applyingRemote = useRef(false);
  const lastEditTs = useRef(0);
  const meta = useRef({ demo: false, edited: false, seededAt: 0 });
  const activeRef = useRef(null); activeRef.current = activeId;
  const modeRef = useRef('boot'); modeRef.current = mode;
  const userRef = useRef(user); userRef.current = user;
  const canRef = useRef(can); canRef.current = can;
  const connectedRef = useRef(true); connectedRef.current = connected;
  const txRef = useRef(tx); txRef.current = tx;
  const shipsRef = useRef([]); shipsRef.current = ships;
  const pendingRef = useRef([]); pendingRef.current = pending;
  const pendingStore = useRef(null);
  const sessionRef = useRef(null);
  const linkRef = useRef(null);
  const docCache = useRef({});
  const upload = useRef(null);
  const planInput = useRef(null), aiInput = useRef(null), docInput = useRef(null);
  const flushing = useRef(false);
  const introStart = useRef(Date.now());
  const toastTimer = useRef(null);
  const aiAbort = useRef(null);
  const booted = useRef(false);

  const ship = ships.find((s) => s.id === activeId) || null;
  const shipRef = useRef(null); shipRef.current = ship;
  const a = useMemo(() => (ship ? analyze(ship, pending, Date.now()) : null), [ship, pending, tick]);
  const aRef = useRef(null); aRef.current = a;
  const deck = ship ? ship.decks.find((d) => d.id === deckId) || ship.decks.find((d) => d.primary) || ship.decks[0] : null;

  // ---------- navigation ----------
  function go(k) {
    if (k !== 'plan') setZoneId(null);
    setTabState(k);
    try { window.history.replaceState(null, '', '#' + k); } catch (e) {}
    try { window.scrollTo({ top: 0 }); } catch (e) {}
  }
  useEffect(() => {
    const f = () => setTabState(readHash());
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  function setLang(v) { setLangState(v); try { localStorage.setItem(LANG_KEY, v); } catch (e) {} }
  function setDeckId(id) { setDeckIdState(id); setZoneId(null); }
  function selectShip(id) { setActiveId(id); setDeckIdState(null); setZoneId(null); }
  function openZone(zid) {
    const f = findZone(shipRef.current, zid); if (!f) return;
    setDeckIdState(f.deck.id); setZoneId(zid); setPlanMode('2d');
    if (tab !== 'plan') go('plan');
  }
  function focusZone(zid) { const f = findZone(shipRef.current, zid); if (!f) return; setDeckIdState(f.deck.id); setZoneId(zid); }
  function notify(text) {
    clearTimeout(toastTimer.current);
    setToast({ id: uid(), text });
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }
  const askConfirm = (c) => setConfirm(c);
  // The vessel shown is gone (deleted here or by someone else): show the first one.
  useEffect(() => {
    if (ships.length && !ships.some((s) => s.id === activeId)) { setActiveId(ships[0].id); setDeckIdState(null); setZoneId(null); }
  }, [ships, activeId]);

  // ---------- start: the site server, or the demo ----------
  useEffect(() => {
    warmCapabilities();
    if (!booted.current) { booted.current = true; boot(); }
    return () => { if (linkRef.current) linkRef.current.stop(); };
  }, []);

  // Finds where the data lives. The page served by a site server, or the installed app pointed at one,
  // works with the server; anywhere else the page is the demo.
  async function boot(base0, note) {
    setGate({ kind: 'wait' });
    if (ARTIFACT) { startDemo(); return; }
    const desktop = isDesktop();
    const base = base0 != null ? base0 : desktop ? loadServer() || '' : '';
    if (desktop && !base) { setGate({ kind: 'connect' }); return; }
    const sess = loadSession();
    // Already signed in here: straight to the site, or to the copy kept on this device without network.
    if (sess && sess.base === base) { startServer(sess); return; }
    let h = null;
    try { h = await health(base); } catch (e) {}
    if (!h) { if (desktop) setGate({ kind: 'down', base }); else startDemo(); return; }
    setGate({ kind: h.setup ? 'setup' : 'login', base, site: h.site, note });
  }

  function seedDemo() {
    const ex = normalize(makeExampleShip());
    meta.current = { demo: true, edited: false, seededAt: Date.now() };
    shipsRef.current = [ex];
    setShips([ex]); setActiveId(ex.id); setDeckIdState(null); setZoneId(null); setLoaded(true);
  }
  async function startDemo() {
    modeRef.current = 'demo'; setMode('demo');
    openPending({ kind: 'demo' });
    let data = null;
    try { const res = await window.storage.get(SHARED_KEY, true); if (res && res.value) data = JSON.parse(res.value); } catch (e) {}
    setGate(null);
    // An untouched demo is re-created after a few hours so its times stay realistic.
    const stale = data && data.demo && !data.edited && Date.now() - (data.seededAt || 0) > STALE_DEMO;
    if (data && Array.isArray(data.ships) && data.ships.length && !stale) {
      knownRev.current = data.rev || 1;
      meta.current = { demo: !!data.demo, edited: !!data.edited, seededAt: data.seededAt || 0 };
      applyingRemote.current = true;
      const list = data.ships.map(normalize);
      shipsRef.current = list;
      setShips(list); setActiveId(list[0].id); setSynced(true); setLoaded(true);
      return;
    }
    knownRev.current = data && data.rev ? data.rev : 0;
    seedDemo();
  }

  function startServer(sess) {
    modeRef.current = 'server'; setMode('server');
    sessionRef.current = sess; setSession(sess);
    setGate({ kind: 'wait', base: sess.base });
    setLinkStatus('connecting');
    openPending({ kind: 'kv', key: 'pending:' + (sess.base || 'here') + ':' + sess.me.id });
    const link = createLink({
      base: sess.base, token: sess.token, me: sess.me,
      getPending: () => pendingRef.current,
      onChange: (v) => { if (linkRef.current !== link) return; shipsRef.current = v; setShips(v); setWaiting(link.waiting()); setLoaded(true); setGate(null); },
      onStatus: (st) => { if (linkRef.current === link) setLinkStatus(st); },
      onPresence: (p) => { if (linkRef.current === link) setPresence(p); },
      onMe: (me, site) => {
        const cur = sessionRef.current;
        if (linkRef.current !== link || !cur || (JSON.stringify(cur.me) === JSON.stringify(me) && cur.site === site)) return;
        const next = { ...cur, me, site }; sessionRef.current = next; setSession(next); saveSession(next);
      },
      onReject: (act, info) => {
        if (linkRef.current !== link) return;
        const t = txRef.current;
        notify(info.refused ? t('Entrée refusée par le serveur : ', 'Entry refused by the server: ') + t(info.refused.fr, info.refused.en).toLowerCase() : errorText(info.error, t));
      },
      onAuthLost: () => { if (linkRef.current === link) signedOut('expired'); },
    });
    linkRef.current = link;
    link.start();
  }
  function onSession(sess) { saveSession(sess); startServer(sess); }
  function connectTo(base) { saveServer(base); boot(base); }

  // The session has ended (signed out here, expired or closed on the server): back to the sign-in screen.
  // The copy of the site kept on this device goes with it; gas tests not yet sent stay for next time.
  function signedOut(note) {
    const link = linkRef.current, s = sessionRef.current;
    linkRef.current = null;
    if (link) { link.stop(); link.forget(); }
    saveSession(null); sessionRef.current = null; setSession(null);
    pendingStore.current = null; setPending([]);
    shipsRef.current = []; setShips([]); setLoaded(false); setPresence([]); setWaiting(0);
    setSheet(null); setMenu(null); setConfirm(null); setZoneId(null);
    docCache.current = {};
    boot(s ? s.base : undefined, note);
  }
  function signOut() {
    const out = () => { const s = sessionRef.current; if (s) request(s.base, s.token, 'POST', '/api/logout', {}).catch(() => {}); signedOut(null); };
    if (pendingRef.current.length) askConfirm({ message: tx('Se déconnecter ?', 'Sign out?'), detail: tx('Les tests de gaz pas encore envoyés restent sur cet appareil et partiront à votre prochaine connexion.', 'Gas tests not sent yet stay on this device and go out at your next sign-in.'), confirmLabel: tx('Se déconnecter', 'Sign out'), onConfirm: out });
    else out();
  }
  // Requests of the account screens. A closed session sends back to the sign-in screen.
  async function call(method, path, body) {
    const s = sessionRef.current; if (!s) throw new ApiError(401, 'auth');
    try { return await request(s.base, s.token, method, path, body); }
    catch (e) { if (e.status === 401) signedOut('expired'); throw e; }
  }
  async function refreshMe() {
    try {
      const r = await call('GET', '/api/me'), cur = sessionRef.current; if (!cur) return;
      const next = { ...cur, me: r.me, site: r.site }; sessionRef.current = next; setSession(next); saveSession(next);
    } catch (e) {}
  }
  async function downloadBackup() {
    const s = sessionRef.current; if (!s) return;
    notify(tx('Préparation de la sauvegarde…', 'Preparing the backup…'));
    let blob;
    try { blob = await fetchBackup(s.base, s.token); }
    catch (e) { notify(tx('Sauvegarde impossible : serveur injoignable.', 'Backup failed: server unreachable.')); return; }
    const res = await saveFile('drydock-' + slug(s.site || 'chantier') + '-' + toLocalInput(Date.now(), true) + '.db', blob, 'application/vnd.sqlite3');
    if (res === 'saved') notify(tx('Sauvegarde téléchargée', 'Backup downloaded'));
    else if (res === 'failed') notify(tx('Export impossible ici', 'Export unavailable here'));
  }

  // ---------- demo: shared through the browser's storage ----------
  useEffect(() => {
    if (mode !== 'demo' || !loaded) return;
    if (applyingRemote.current) { applyingRemote.current = false; return; }
    const rev = knownRev.current + 1; knownRev.current = rev;
    const payload = JSON.stringify({ ships, rev, editor: myId.current, ts: Date.now(), ...meta.current });
    Promise.resolve(window.storage.set(SHARED_KEY, payload, true)).then(() => setSynced(true), () => setSynced(false));
  }, [ships, loaded, mode]);

  useEffect(() => {
    if (mode !== 'demo' || !loaded) return undefined;
    const poll = async () => {
      try {
        const res = await window.storage.get(SHARED_KEY, true);
        if (res && res.value) {
          const data = JSON.parse(res.value);
          if (data.rev > knownRev.current) {
            knownRev.current = data.rev;
            if (data.editor !== myId.current && Date.now() - lastEditTs.current > 2500 && Array.isArray(data.ships) && data.ships.length) {
              meta.current = { demo: !!data.demo, edited: !!data.edited, seededAt: data.seededAt || 0 };
              applyingRemote.current = true;
              const list = data.ships.map(normalize);
              shipsRef.current = list;
              setShips(list);
            }
          }
          setSynced(true);
        }
      } catch (e) {}
      try {
        let pres = {};
        try { const pr = await window.storage.get(PRESENCE_KEY, true); if (pr && pr.value) pres = JSON.parse(pr.value); } catch (e) {}
        const t = Date.now(); pres[myId.current] = t;
        Object.keys(pres).forEach((k) => { if (t - pres[k] > 20000) delete pres[k]; });
        setOnline(Object.keys(pres).length || 1);
        await window.storage.set(PRESENCE_KEY, JSON.stringify(pres), true);
      } catch (e) {}
    };
    poll();
    const iv = setInterval(poll, 3500);
    return () => clearInterval(iv);
  }, [loaded, mode]);
  useEffect(() => { const tk = setInterval(() => setTick((x) => x + 1), 15000); return () => clearInterval(tk); }, []);

  // ---------- connectivity and the gas tests waiting on this device ----------
  useEffect(() => {
    setNetOnline(typeof navigator !== 'undefined' ? navigator.onLine !== false : true);
    const up = () => { setNetOnline(true); if (linkRef.current) linkRef.current.wake(); }, down = () => setNetOnline(false);
    window.addEventListener('online', up); window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  // The queue lives with the demo in the browser, or per site account in IndexedDB (photos are large).
  async function openPending(store) {
    pendingStore.current = null;
    let list = [];
    try {
      if (store.kind === 'demo') { const r = await window.storage.get(PENDING_KEY, false); if (r && r.value) list = JSON.parse(r.value); }
      else list = await kvGet(store.key);
    } catch (e) {}
    pendingStore.current = store;
    pendingRef.current = Array.isArray(list) ? list : [];
    setPending(pendingRef.current);
  }
  useEffect(() => {
    const st = pendingStore.current; if (!st) return;
    if (st.kind === 'demo') Promise.resolve(window.storage.set(PENDING_KEY, JSON.stringify(pending), false)).catch(() => {});
    else kvSet(st.key, pending);
  }, [pending]);
  useEffect(() => { if (loaded && connected && pending.length && !flushing.current) flushPending(); }, [loaded, connected, pending]);

  async function flushPending() {
    if (flushing.current) return;
    flushing.current = true;
    try {
      for (const item of [...pendingRef.current]) {
        if (!connectedRef.current) break;
        let key;
        try { key = await storeDoc('check:' + item.check.id, item.dataUrl, item.check.fileName, item.shipId); }
        catch (e) { break; } // the network is not back after all: next time
        // In the demo the test goes out under the role it was recorded with; a site server stamps the account.
        const by = modeRef.current === 'server' ? userRef.current : item.by || userRef.current;
        const action = { id: newActionId(), type: 'check.add', shipId: item.shipId, at: Date.now(), by, zoneId: item.zoneId, check: { ...item.check, key }, offline: true };
        try {
          if (modeRef.current === 'server') {
            const link = linkRef.current; if (!link) break;
            const res = await link.dispatch(action, { wait: true });
            if (res && res.error === 'stopped') break;
          } else {
            const r = applyAction(shipsRef.current, action);
            shipsRef.current = r.ships; markEdit(); setShips(r.ships);
          }
        } catch (e) {
          if (!(e instanceof ActionError)) throw e;
          if (e.code !== 'exists') notify(tx('Test de gaz non enregistré. ', 'Gas test not recorded. ') + errorText(e.code, tx));
        }
        setPending((p) => p.filter((x) => x.id !== item.id));
      }
    } finally { flushing.current = false; }
  }

  // Launch animation: hold for the wordmark (and up to 4 s for the data), then let the app fade in.
  // Any tap or key skips it.
  const settled = loaded || !!(gate && gate.kind !== 'wait');
  useEffect(() => {
    if (introOut) return undefined;
    if (prefersReducedMotion()) { setIntroOut(true); return undefined; }
    const t = setTimeout(() => setIntroOut(true), Math.max(0, (settled ? 1550 : 4000) - (Date.now() - introStart.current)));
    const skip = () => setIntroOut(true);
    window.addEventListener('pointerdown', skip, { once: true }); window.addEventListener('keydown', skip, { once: true });
    return () => { clearTimeout(t); window.removeEventListener('pointerdown', skip); window.removeEventListener('keydown', skip); };
  }, [settled, introOut]);
  useEffect(() => {
    if (!introOut) return undefined;
    const t = setTimeout(() => setIntro(false), prefersReducedMotion() ? 0 : 440);
    return () => clearTimeout(t);
  }, [introOut]);

  // ---------- changes ----------
  function markEdit() { lastEditTs.current = Date.now(); meta.current.edited = true; }
  const allowed = (type, zone) => canRef.current(type, zone);
  const zoneOf = (zid) => { const f = findZone(shipRef.current, zid); return f ? f.zone : null; };

  // Every change is an action (src/lib/actions.js), applied at once on this screen. With a site server
  // it is also queued for the server, which checks it again and passes it on to every other screen.
  // Returns what the action reports (a refused entry), or null when it could not be made.
  function dispatch(type, payload, shipId) {
    const action = { id: newActionId(), type, shipId: shipId || activeRef.current, at: Date.now(), by: userRef.current, ...payload };
    try {
      if (modeRef.current === 'server') {
        const link = linkRef.current;
        if (!link || (!connectedRef.current && type !== 'check.add')) throw new ActionError('offline');
        return link.dispatch(action) || {};
      }
      const r = applyAction(shipsRef.current, action, { pending: pendingRef.current });
      shipsRef.current = r.ships;
      markEdit();
      setShips(r.ships);
      return r.result || {};
    } catch (e) {
      if (!(e instanceof ActionError)) throw e;
      notify(errorText(e.code, tx));
      return null;
    }
  }

  function updateShip(patch) { if (allowed('ship.update')) dispatch('ship.update', { patch }); }
  function updateDeck(did, patch) { if (allowed('deck.update')) dispatch('deck.update', { deckId: did, patch }); }
  function updateZone(zid, patch) { if (allowed('zone.update', zoneOf(zid))) dispatch('zone.update', { zoneId: zid, patch }); }
  function setZoneStatus(zid, status) { if (allowed('zone.status', zoneOf(zid))) dispatch('zone.status', { zoneId: zid, status }); }
  function addZone(did, type, px, py) {
    if (!allowed('zone.add')) return;
    const id = uid();
    if (dispatch('zone.add', { deckId: did, zone: { id, type, x: clamp(px - 9, 0, 82), y: clamp(py - 6, 0, 88) } })) setZoneId(id);
  }
  function removeZone(zid) {
    if (!allowed('zone.remove', zoneOf(zid))) return;
    askConfirm({ message: tx('Supprimer cette zone ?', 'Delete this zone?'), detail: tx('Son permis, ses contrôles et son registre d’accès sont supprimés.', 'Its permit, checks and access register are deleted.'), confirmLabel: tx('Supprimer la zone', 'Delete zone'), onConfirm: () => {
      if (dispatch('zone.remove', { zoneId: zid })) setZoneId(null);
    } });
  }

  function addDeck() {
    if (!allowed('deck.add')) return;
    const nd = { id: uid(), name: tx('Nouveau pont', 'New deck'), layout: 'main', aiRooms: null, zones: [] };
    if (dispatch('deck.add', { decks: [nd] })) { setDeckId(nd.id); setSheet({ kind: 'deck', deckId: nd.id }); }
  }
  function removeDeck(did) {
    const s0 = shipRef.current; if (!allowed('deck.remove') || !s0 || s0.decks.length <= 1) return;
    const d0 = s0.decks.find((d) => d.id === did); if (!d0) return;
    askConfirm({ message: tx('Supprimer le pont « ', 'Delete the deck “') + d0.name + tx(' » ?', '”?'), detail: tx('Ses ' + d0.zones.length + ' zones sont supprimées.', 'Its ' + d0.zones.length + ' zones are deleted.'), confirmLabel: tx('Supprimer le pont', 'Delete deck'), onConfirm: () => {
      if (dispatch('deck.remove', { deckId: did })) setDeckId(null);
    } });
  }
  function addShip() {
    if (!allowed('ship.add')) return;
    const s = normalize(makeBlankShip(tx('Nouveau navire', 'New vessel')));
    if (dispatch('ship.add', { ship: s }, s.id)) { selectShip(s.id); setSheet({ kind: 'vessel', isNew: true }); }
  }
  function addExample() {
    if (!allowed('ship.add')) return;
    const s = normalize(makeAtalante());
    if (dispatch('ship.add', { ship: s }, s.id)) { selectShip(s.id); notify(tx('Navire ajouté', 'Vessel added')); }
  }
  function removeShip(id) {
    if (!allowed('ship.remove') || shipsRef.current.length <= 1) return;
    const s0 = shipsRef.current.find((s) => s.id === id); if (!s0) return;
    askConfirm({ message: tx('Supprimer ', 'Delete ') + s0.name + ' ?', detail: tx('Ses ponts, zones, équipes et coûts sont supprimés.', 'Its decks, zones, crew and costs are deleted.'), confirmLabel: tx('Supprimer le navire', 'Delete vessel'), onConfirm: () => {
      dispatch('ship.remove', {}, id);
    } });
  }

  // Images: deck plans, permits, gas test sheets, and plans for the AI reading.
  function pickPlanImage(did) { if (!allowed('deck.update')) return; upload.current = { kind: 'plan', deckId: did }; if (planInput.current) planInput.current.click(); }
  async function onPlanFile(e) {
    const file = e.target.files && e.target.files[0]; e.target.value = '';
    const ctx = upload.current; upload.current = null; if (!file || !ctx) return;
    let img;
    try { const c = await readImage(file, 1100); img = c.toDataURL('image/jpeg', 0.72); }
    catch (err) { notify(tx('Image illisible', 'Unreadable image')); return; }
    if (dispatch('deck.update', { deckId: ctx.deckId, patch: { planImage: img } })) notify(tx('Plan importé', 'Plan imported'));
  }
  function clearPlanImage(did) { updateDeck(did, { planImage: null }); }

  function startAi() { if (!allowed('deck.add')) return; if (aiInput.current) aiInput.current.click(); }
  async function onAiFile(e) {
    const file = e.target.files && e.target.files[0]; e.target.value = ''; if (!file) return;
    const ctl = new AbortController(); aiAbort.current = ctl;
    setSheet({ kind: 'ai', phase: 'loading' });
    let result = null;
    try { const c = await readImage(file, 1400); result = await analysePlan(c, ctl.signal); }
    catch (err) { if (err && err.code === 'cancelled') return; }
    if (ctl.signal.aborted) return;
    setSheet({ kind: 'ai', phase: 'done', result: result ? { demo: false, decks: result.decks } : AI_FALLBACK });
  }
  function cancelAi() { if (aiAbort.current) aiAbort.current.abort(); }
  function applyAi(result) {
    if (!allowed('deck.add') || !result) return;
    const valid = ['main', 'cabins', 'machinery', 'technical'];
    const cl = (v, lo, hi) => clamp(Number(v) || 0, lo, hi);
    const room = (r) => ({ x: 48 + cl(r.x, 0, 96) * 1.04, y: 26 + cl(r.y, 0, 96) * 2.4, w: Math.max(8, cl(r.w, 2, 100) * 1.04), h: Math.max(7, cl(r.h, 2, 100) * 2.4), fr: r.fr || r.en || '?', en: r.en || r.fr || '?' });
    const decks = result.decks.slice(0, 8).map((d) => ({
      id: uid(), name: String(d.name || 'Pont (IA)').slice(0, 60), layout: valid.includes(d.layout) ? d.layout : 'main',
      aiRooms: (d.compartments || []).slice(0, 12).map(room),
      zones: (d.suggestedZones || []).filter((z) => HAZARDS[z.type]).slice(0, 4).map((z) => ({
        id: uid(), type: z.type, x: cl(z.x, 0, 84), y: cl(z.y, 0, 88), w: cl(z.w, 6, 40), h: cl(z.h, 5, 30),
        work: String((lang === 'en' ? z.workEn || z.workFr : z.workFr || z.workEn) || '').slice(0, 80),
      })),
    }));
    if (!decks.length || !dispatch('deck.add', { decks, source: 'ai' })) return;
    setDeckId(decks[0].id); setPlanMode('2d'); if (tab !== 'plan') go('plan');
    notify(tx('Ponts créés', 'Decks created'));
  }

  function pickDoc(zid, kind) {
    if (!allowed(kind === 'check' ? 'check.add' : 'permit.set', zoneOf(zid))) return;
    upload.current = { kind, zoneId: zid, shipId: activeRef.current }; if (docInput.current) docInput.current.click();
  }
  async function onDocFile(e) {
    const file = e.target.files && e.target.files[0]; e.target.value = '';
    const ctx = upload.current; upload.current = null; if (!file || !ctx) return;
    let dataUrl;
    try { const c = await readImage(file, 1000); dataUrl = c.toDataURL('image/jpeg', 0.62); }
    catch (err) { notify(tx('Image illisible', 'Unreadable image')); return; }
    if (ctx.kind === 'check') { recordCheck(ctx, dataUrl, file.name); return; }
    let key;
    try { key = await storeDoc(ctx.zoneId + ':permit:' + uid(), dataUrl, file.name, ctx.shipId); }
    catch (err) { notify(tx('Envoi impossible : vérifiez le réseau, puis réessayez.', 'Upload failed: check the network, then try again.')); return; }
    if (dispatch('permit.set', { zoneId: ctx.zoneId, permit: { name: file.name, key } }, ctx.shipId)) notify(tx('Permis importé', 'Permit uploaded'));
  }
  // A gas test sheet goes out at once when the network allows. Otherwise it waits on this device, counts
  // for the entry gate meanwhile, and keeps the time it was taken.
  async function recordCheck(ctx, dataUrl, fileName) {
    const check = { id: uid(), ts: Date.now(), by: tx('Contrôleur', 'Tester'), fileName };
    if (connectedRef.current) {
      let key = null;
      try { key = await storeDoc('check:' + check.id, dataUrl, fileName, ctx.shipId); } catch (err) {}
      if (key) {
        if (dispatch('check.add', { zoneId: ctx.zoneId, check: { ...check, key } }, ctx.shipId)) notify(tx('Contrôle enregistré', 'Check recorded'));
        return;
      }
    }
    setPending((p) => [{ id: check.id, shipId: ctx.shipId, zoneId: ctx.zoneId, check, dataUrl, by: userRef.current }, ...p]);
    notify(tx('Gardé sur l’appareil, envoyé au retour du réseau', 'Kept on this device, sent when back online'));
  }
  // Pictures go to the site server (the vessel keeps their key), or to the browser's storage in the demo.
  async function storeDoc(name, dataUrl, fileName, shipId) {
    if (modeRef.current === 'server') {
      const s = sessionRef.current;
      const key = await uploadImage(s.base, s.token, dataUrl, fileName, shipId);
      docCache.current[key] = dataUrl;
      return key;
    }
    const key = 'docfile:' + name;
    try { await window.storage.set(key, dataUrl, true); } catch (err) {}
    docCache.current[key] = dataUrl;
    return key;
  }
  async function loadDoc(obj) {
    if (!obj) return null;
    if (obj.data) return obj.data;
    if (!obj.key) return null;
    if (docCache.current[obj.key]) return docCache.current[obj.key];
    const s = sessionRef.current;
    if (modeRef.current === 'server' && s && obj.key.startsWith('f_')) {
      try { const d = await fetchImage(s.base, s.token, obj.key); docCache.current[obj.key] = d; return d; } catch (e) { return null; }
    }
    try { const r = await window.storage.get(obj.key, true); if (r && r.value) { docCache.current[obj.key] = r.value; return r.value; } } catch (e) {}
    return null;
  }
  function openDoc(kind, obj) { setSheet({ kind: 'doc', docKind: kind, obj }); }
  function removePermit(zid) {
    if (!allowed('permit.remove')) return;
    askConfirm({ message: tx('Retirer ce permis ?', 'Remove this permit?'), confirmLabel: tx('Retirer le permis', 'Remove permit'), onConfirm: () => dispatch('permit.remove', { zoneId: zid }) });
  }
  function setPermitUntil(zid, ts) { if (allowed('permit.until')) dispatch('permit.until', { zoneId: zid, validUntil: ts }); }

  // Access register: the gate refuses an entry and the refusal is logged, here and again on the server.
  function checkIn(zid, name) {
    const n = (name || '').trim(); if (!n) return { ok: false, empty: true };
    if (!allowed('entry.in')) return { ok: false };
    const r = dispatch('entry.in', { zoneId: zid, entry: { id: uid(), name: n } });
    if (!r) return { ok: false };
    return r.refused ? { ok: false, ...r.refused } : { ok: true };
  }
  function checkOut(zid, entryId) { if (allowed('entry.out')) dispatch('entry.out', { zoneId: zid, entryId }); }

  function fwAdd(name) {
    const n = (name || '').trim(); if (!allowed('fw.add') || !n) return;
    dispatch('fw.add', { fw: { id: uid(), name: n } });
  }
  function fwAssign(fwId, zid) { if (allowed('fw.assign')) dispatch('fw.assign', { fwId, zoneId: zid }); }
  function fwRelease(fwId, ask) {
    if (!allowed('fw.release')) return;
    const run = () => { if (dispatch('fw.release', { fwId })) notify(tx('Fire watch libéré', 'Fire watch released')); };
    if (ask) askConfirm({ message: tx('Libérer ce fire watch ?', 'Release this fire watch?'), detail: tx('Les travaux à chaud de sa zone seront bloqués.', 'Hot work in that zone will be blocked.'), confirmLabel: tx('Libérer', 'Release'), onConfirm: run });
    else run();
  }
  function fwRemove(fwId) { if (allowed('fw.remove')) dispatch('fw.remove', { fwId }); }
  function setCrew(patch) { if (allowed('crew.set')) dispatch('crew.set', { patch }); }

  function rentalAdd(r) { if (allowed('rental.add')) dispatch('rental.add', { rental: { id: uid(), ...r } }); }
  function rentalReturn(id) { if (allowed('rental.return') && dispatch('rental.return', { rentalId: id })) notify(tx('Restitution enregistrée', 'Return recorded')); }
  // Valve lockouts, from the piping module: who locked which valve, and when it was released.
  function lockValve({ valve, line }) {
    if (!allowed('lock.add') || !valve) return;
    if ((shipRef.current.lockouts || []).some((l) => !l.releasedAt && l.valve === valve)) return;
    if (dispatch('lock.add', { lock: { id: uid(), valve, line: line || null } })) notify(tx('Vanne consignée', 'Valve locked out'));
  }
  function unlockValve(id) {
    if (!allowed('lock.release')) return;
    const l = (shipRef.current.lockouts || []).find((x) => x.id === id); if (!l || l.releasedAt) return;
    askConfirm({ message: tx('Déconsigner ', 'Release ') + l.valve + ' ?', detail: tx('Vérifiez que plus personne ne travaille sur la ligne avant de rouvrir la vanne.', 'Make sure nobody is working on the line any more before the valve is reopened.'), confirmLabel: tx('Déconsigner', 'Release'), onConfirm: () => {
      if (dispatch('lock.release', { lockId: id })) notify(tx('Consignation levée', 'Lockout released'));
    } });
  }

  function setCosts(patch) { if (allowed('costs.set')) dispatch('costs.set', { patch }); }
  function setSchedule(patch) { if (allowed('ship.update')) dispatch('ship.update', { patch: { schedule: patch } }); }

  async function exportFile(name, text, mime, okText) {
    const res = await saveFile(name, text, mime);
    if (res === 'saved') notify(okText);
    else if (res === 'failed') notify(tx('Export impossible ici', 'Export unavailable here'));
  }
  function exportTimesheet() {
    const s = shipRef.current, an = aRef.current; if (!s || !an) return;
    const C = s.costs, fr = lang !== 'en', sep = fr ? ';' : ',';
    const dec = (v) => (fr ? v.toFixed(2).replace('.', ',') : v.toFixed(2));
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const head = [tx('Date', 'Date'), tx('Entreprise', 'Company'), tx('Travaux', 'Work'), tx('Pont', 'Deck'), tx('Nom', 'Name'), tx('Entrée', 'In'), tx('Sortie', 'Out'), tx('Heures', 'Hours'), tx('Taux horaire', 'Hourly rate'), tx('Coût', 'Cost') + ' (' + C.currency + ')'];
    const rows = timesheetLines(an).map((l) => {
      const h = l.ms / HOUR, rate = l.kind === 'fw' ? C.fireWatch : C.labour;
      return [fmtDate(l.from, lang, { day: '2-digit', month: '2-digit', year: 'numeric' }), l.company || tx('Sans entreprise', 'No company'), l.work, l.deck, l.name, fmtTime(l.from, lang), l.to ? fmtTime(l.to, lang) : tx('en cours', 'ongoing'), dec(h), dec(rate), dec(h * rate)];
    });
    const csv = '﻿' + [head, ...rows].map((r) => r.map(q).join(sep)).join('\r\n') + '\r\n';
    exportFile(tx('pointage', 'timesheet') + '-' + slug(s.name) + '-' + toLocalInput(Date.now(), true) + '.csv', csv, 'text/csv', tx('Pointage exporté', 'Timesheet exported'));
  }

  // Demo only: the shared coordination code.
  function login(code) {
    if (String(code || '').trim().toUpperCase() !== COORD_CODE) return false;
    setRole('coordinator'); notify(tx('Mode coordination', 'Coordination mode')); return true;
  }
  function logout() { setRole('viewer'); notify(tx('Lecture seule', 'View only')); }
  function resetDemo() {
    askConfirm({ message: tx('Réinitialiser la démo ?', 'Reset the demo?'), detail: tx('Les navires et modifications de cet appareil sont remplacés par l’exemple.', 'Vessels and changes on this device are replaced by the sample.'), confirmLabel: tx('Réinitialiser', 'Reset'), onConfirm: () => {
      markEdit(); setPending([]); seedDemo(); go('overview'); notify(tx('Démo réinitialisée', 'Demo reset'));
    } });
  }
  function openMenu(kind, e) { setMenu({ kind, anchor: e.currentTarget }); }
  function openLogin() { if (!server) setSheet({ kind: 'login' }); }

  // ---------- render ----------
  const actions = { updateShip, updateDeck, updateZone, setZoneStatus, addZone, removeZone, addDeck, removeDeck, pickPlanImage, clearPlanImage, startAi,
    pickDoc, openDoc, removePermit, setPermitUntil, checkIn, checkOut, fwAdd, fwAssign, fwRelease, fwRemove, setCrew, rentalAdd, rentalReturn, lockValve, unlockValve, setCosts, setSchedule, exportTimesheet, exportFile };
  const ctx = { ships, ship, a, lang, tx, canEdit, can, mode, user, session, presence, connected, synced, online, pending, deck, zoneId, setZoneId, setDeckId, focusZone, planMode, setPlanMode, tab, go, openZone,
    notify, askConfirm, actions, openSheet: setSheet, openLogin, loadDoc, findZone: (zid) => findZone(shipRef.current, zid), call, refreshMe };

  const introHold = intro && !introOut;
  const syncing = server ? waiting > 0 : !synced;
  const statusText = connected ? (syncing ? tx('Synchronisation', 'Syncing') : tx('En direct', 'Live')) : tx('Hors-ligne', 'Offline');
  const dotClass = 'live-dot' + (!connected ? ' off' : syncing ? ' sync' : '');
  const roleText = server ? roleName(user, tx) : canEdit ? tx('Coordination', 'Coordination') : tx('Lecture seule', 'View only');
  const isAdmin = server && user.role === 'admin', isCoord = server && (user.role === 'admin' || user.role === 'coordinator');
  const S = a ? a.schedule : null;
  const dayText = S ? (S.started ? tx('Jour ', 'Day ') + S.dayNo + tx(' sur ', ' of ') + S.calDays + tx(' en cale', ' in dock') : tx('Entrée en cale le ', 'Docking on ') + fmtDate(S.dockIn, lang)) : '';
  const tabLabel = (t) => tx(t.fr, t.en);
  const others = presence.length > 8 ? presence.length - 8 : 0;

  let view = null;
  if (ship && a) view = tab === 'plan' ? <PlanView /> : tab === 'works' ? <Works /> : tab === 'crew' ? <Crew /> : tab === 'costs' ? <Costs /> : <Overview />;

  return (
    <AppCtx.Provider value={ctx}>
      {intro && <Intro out={introOut} />}
      {gate && !loaded ? (
        <Gate kind={gate.kind} base={gate.base} site={gate.site} note={gate.note} lang={lang} setLang={setLang} langs={LANGS} tx={tx}
          offline={server && linkStatus === 'offline'} onSession={onSession} onConnect={connectTo}
          onChangeServer={() => setGate({ kind: 'connect', base: gate.base })} onRetry={() => boot(gate.base)} onSignOut={server ? signOut : null} />
      ) : (
        <div className="app" data-hold={introHold ? 'true' : 'false'}>
          <a className="skip" href="#main">{tx('Aller au contenu', 'Skip to content')}</a>
          <input ref={planInput} type="file" accept="image/*" onChange={onPlanFile} hidden />
          <input ref={aiInput} type="file" accept="image/*" onChange={onAiFile} hidden />
          <input ref={docInput} type="file" accept="image/*" onChange={onDocFile} hidden />
          <div className={'shell' + (a && a.alerts.length ? ' has-alarms' : '')}>
            <header className="topbar">
              <div className="brand"><BrandMark size={22} /><span className="brand-name">DryDock Safety</span></div>
              {ship && (
                <button type="button" className="vessel-btn" aria-haspopup="menu" aria-label={tx('Navire : ', 'Vessel: ') + ship.name + ', ' + dayText} onClick={(e) => openMenu('vessel', e)}>
                  <span className="tx"><span className="nm">{ship.name}</span><span className="mt">{dayText}</span></span>
                  <ChevronsUpDown size={15} aria-hidden="true" />
                </button>)}
              {ship && a && <AlarmBar alerts={a.alerts} lang={lang} tx={tx} onOpen={openZone} onAll={() => go('overview')} />}
              <div className="topbar-end">
                <button type="button" className="status-pill" onClick={(e) => (server || canEdit ? openMenu('more', e) : openLogin())}
                  aria-label={statusText + ', ' + roleText + (server ? ', ' + user.name : canEdit ? '' : ', ' + tx('se connecter', 'sign in'))}>
                  <span className={dotClass} aria-hidden="true" />{statusText}
                  {pending.length > 0 && <span className="cnt">{pending.length}</span>}
                  <span className="sep" aria-hidden="true" />
                  <span className="role">{server ? <UserRound size={14} aria-hidden="true" /> : canEdit ? <LockOpen size={14} aria-hidden="true" /> : <Lock size={14} aria-hidden="true" />}<span className="role-t">{roleText}</span></span>
                </button>
                <button type="button" className="icon-btn" aria-label={tx('Plus d’options', 'More options')} aria-haspopup="menu" onClick={(e) => openMenu('more', e)}><Ellipsis size={18} strokeWidth={2.2} aria-hidden="true" /></button>
              </div>
            </header>
            <nav className="rail" aria-label={tx('Navigation', 'Navigation')}>
              {TABS.map(({ key, Icon, ...t }) => (
                <button key={key} type="button" className="rail-item" aria-current={tab === key ? 'page' : undefined} onClick={() => go(key)}>
                  <Icon size={20} strokeWidth={tab === key ? 2.2 : 1.9} aria-hidden="true" /><span>{tabLabel(t)}</span>
                  {key === 'overview' && a && a.alertCount > 0 && <span className="badge" aria-label={a.alertCount + ' ' + tx('alertes', 'alerts')}>{a.alertCount}</span>}
                </button>))}
            </nav>
            <main id="main" className="page" tabIndex={-1}>{view}</main>
            <footer className="foot">{server
              ? 'DryDock Safety' + (session && session.site ? ', ' + session.site : '')
              : tx('DryDock Safety, version bêta. Permis et tests affichés sont des exemples de démonstration.', 'DryDock Safety, beta. Permits and tests shown are demonstration samples.')}</footer>
          </div>
          {ship && (
            <nav className="tabbar" aria-label={tx('Sections', 'Sections')}>
              {TABS.map(({ key, Icon, ...t }) => { const on = tab === key; return (
                <button key={key} type="button" aria-current={on ? 'page' : undefined} onClick={() => go(key)}>
                  <span className="ico"><Icon size={23} strokeWidth={on ? 2.3 : 1.9} aria-hidden="true" />{key === 'overview' && a && a.alertCount > 0 && <span className="badge" aria-label={a.alertCount + ' ' + tx('alertes', 'alerts')}>{a.alertCount}</span>}</span>
                  <span className="lbl">{tabLabel(t)}</span>
                </button>); })}
            </nav>)}
        </div>
      )}

      {menu && menu.kind === 'vessel' && (
        <Menu anchor={menu.anchor} align="start" label={tx('Navires', 'Vessels')} onClose={() => setMenu(null)}>
          <MenuLabel>{tx('Navires', 'Vessels')}</MenuLabel>
          {ships.map((s) => <MenuItem key={s.id} role="menuitemradio" checked={s.id === activeId} onSelect={() => selectShip(s.id)}>{s.name}</MenuItem>)}
          {canEdit && <>
            <MenuSep />
            <MenuItem icon={<Pencil size={17} />} onSelect={() => setSheet({ kind: 'vessel' })}>{tx('Modifier le navire', 'Edit vessel')}</MenuItem>
            <MenuItem icon={<Plus size={17} />} onSelect={addShip}>{tx('Nouveau navire', 'New vessel')}</MenuItem>
            {!server && !ships.some((s) => s.name === "L'Atalante") && <MenuItem icon={<ShipIcon size={17} />} onSelect={addExample} sub={tx('Plan photographié et lu par l’IA', 'Photographed plan read by AI')}>{tx('Ajouter l’exemple L’Atalante', 'Add the L’Atalante sample')}</MenuItem>}
            {ships.length > 1 && <MenuItem danger icon={<Trash2 size={17} />} onSelect={() => removeShip(activeId)}>{tx('Supprimer ce navire', 'Delete this vessel')}</MenuItem>}
          </>}
        </Menu>)}
      {menu && menu.kind === 'more' && (
        <Menu anchor={menu.anchor} label={tx('Options', 'Options')} onClose={() => setMenu(null)}>
          <MenuItem icon={<ClipboardList size={17} />} onSelect={() => setSheet({ kind: 'report' })}>{tx('Rapport journalier', 'Daily report')}</MenuItem>
          <MenuSep />
          <MenuLabel>{tx('Langue', 'Language')}</MenuLabel>
          <Segmented block value={lang} onChange={setLang} label={tx('Langue', 'Language')} options={LANGS} />
          {server ? <>
            <MenuSep />
            <MenuLabel>{connected ? presence.length + ' ' + tx(presence.length > 1 ? 'personnes connectées' : 'personne connectée', presence.length > 1 ? 'people online' : 'person online') : tx('Hors ligne : présence inconnue', 'Offline: presence unknown')}</MenuLabel>
            {connected && presence.slice(0, 8).map((p) => (
              <div key={p.id} className="menu-item static presence"><span className="live-dot" aria-hidden="true" /><span className="nm">{p.name}</span><span className="rl">{roleName(p, tx)}</span></div>))}
            {connected && others > 0 && <div className="menu-item static">{tx('et ', 'and ') + others + tx(others > 1 ? ' autres' : ' autre', ' more')}</div>}
            <MenuSep />
            <MenuLabel>{user.name}</MenuLabel>
            {isAdmin && <MenuItem icon={<UserCog size={17} />} onSelect={() => setSheet({ kind: 'accounts' })}>{tx('Comptes', 'Accounts')}</MenuItem>}
            {isCoord && <MenuItem icon={<BookText size={17} />} onSelect={() => setSheet({ kind: 'journal' })}>{tx('Journal du serveur', 'Server journal')}</MenuItem>}
            {isAdmin && <MenuItem icon={<DatabaseBackup size={17} />} onSelect={downloadBackup} sub={tx('Copie complète de la base du chantier', 'Full copy of the site database')}>{tx('Télécharger une sauvegarde', 'Download a backup')}</MenuItem>}
            <MenuItem icon={<KeyRound size={17} />} onSelect={() => setSheet({ kind: 'password' })}>{tx('Changer le mot de passe', 'Change password')}</MenuItem>
            <MenuItem icon={<LogOut size={17} />} onSelect={signOut}>{tx('Se déconnecter', 'Sign out')}</MenuItem>
          </> : <>
            <MenuItem role="menuitemcheckbox" checked={simOffline} keepOpen onSelect={() => setSimOffline((v) => !v)} trail={<span className={'switch' + (simOffline ? ' on' : '')} aria-hidden="true" />}>{tx('Simuler hors-ligne', 'Simulate offline')}</MenuItem>
            <div className="menu-item static"><span className={dotClass} aria-hidden="true" />{online} {tx(online > 1 ? 'personnes connectées' : 'personne connectée', online > 1 ? 'people online' : 'person online')}</div>
            <MenuItem icon={<RotateCcw size={17} />} onSelect={resetDemo}>{tx('Réinitialiser la démo', 'Reset the demo')}</MenuItem>
            <MenuSep />
            {canEdit
              ? <MenuItem icon={<LogOut size={17} />} onSelect={logout}>{tx('Quitter la coordination', 'Leave coordination')}</MenuItem>
              : <MenuItem icon={<LogIn size={17} />} onSelect={openLogin}>{tx('Accès coordination', 'Coordination access')}</MenuItem>}
          </>}
        </Menu>)}

      {sheet && sheet.kind === 'login' && <LoginSheet onClose={() => setSheet(null)} login={login} />}
      {sheet && sheet.kind === 'report' && ship && <ReportSheet onClose={() => setSheet(null)} />}
      {sheet && sheet.kind === 'doc' && <DocSheet docKind={sheet.docKind} obj={sheet.obj} onClose={() => setSheet(null)} />}
      {sheet && sheet.kind === 'ai' && <AiSheet phase={sheet.phase} result={sheet.result} onApply={applyAi} onCancel={cancelAi} onClose={() => setSheet(null)} />}
      {sheet && sheet.kind === 'vessel' && ship && <VesselSheet key={ship.id} isNew={!!sheet.isNew} onClose={() => setSheet(null)} />}
      {sheet && sheet.kind === 'deck' && ship && <DeckSheet deckId={sheet.deckId} onClose={() => setSheet(null)} />}
      {sheet && sheet.kind === 'rental' && ship && <RentalSheet onClose={() => setSheet(null)} />}
      {sheet && sheet.kind === 'accounts' && server && <AccountsSheet onClose={() => setSheet(null)} />}
      {sheet && sheet.kind === 'journal' && server && <JournalSheet onClose={() => setSheet(null)} />}
      {sheet && sheet.kind === 'password' && server && <PasswordSheet onClose={() => setSheet(null)} />}
      {confirm && <ConfirmSheet message={confirm.message} detail={confirm.detail} confirmLabel={confirm.confirmLabel} cancelLabel={tx('Annuler', 'Cancel')} onConfirm={confirm.onConfirm} onClose={() => setConfirm(null)} />}
      {toast && <div key={toast.id} className="toast" role="status">{toast.text}</div>}
    </AppCtx.Provider>
  );
}
