// Piping & plating 3D: type a line ("BW-101"), a system ("ballast") or a plate ("PL-1012") and see
// it lit up from end to end on the ship's 3D model, with what the site's safety data says about
// the places it goes through. Loaded only when the user opens it (React.lazy in Plan.jsx).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Pause, Play, Search, SkipBack, SkipForward, SlidersHorizontal, X } from 'lucide-react';
import { useApp } from '../lib/ctx.js';
import { usePalette } from '../lib/palette.js';
import { BG, fmtClock, fmtNum, pick } from '../lib/i18n.js';
import { STATUS, zoneTitle } from '../lib/model.js';
import { roomKindByName, zoneCompartmentNames } from '../lib/geo.js';
import { prefersReducedMotion } from '../lib/platform.js';
import { Chip, HazardTile, Mark, Plate, Sheet, useIsCompact } from '../components/ui.jsx';
import { colon } from './text.js';
import { PipeViewer } from '../components/pipe3d.js';
import { DEFAULT_LINE_PATTERN, DEFAULT_PLATE_PATTERN, classifyModel, patternError } from '../lib/piping/attrs.js';
import { buildSearchIndex, normKey, suggest } from '../lib/piping/search.js';
import { orderSegments, routeLength, traversal } from '../lib/piping/route.js';
import { boxGap, dist, itemBox, shapeOf, worldPoints } from '../lib/piping/geom.js';
import { safetyReport } from '../lib/piping/safety.js';
import { systemInfo } from '../lib/piping/systems.js';
import { buildDemoModel } from '../lib/piping/demo.js';
import { loadModelFiles } from '../lib/piping/load.js';

// ---------- settings (kept on this device) ----------
const SETTINGS_KEY = 'dd_piping_settings';
const DEFAULTS = { linePattern: '', platePattern: '', tol: 0.05 };
function readSettings() {
  try { const s = JSON.parse(window.localStorage.getItem(SETTINGS_KEY) || 'null'); return s ? { ...DEFAULTS, ...s } : { ...DEFAULTS }; } catch (e) { return { ...DEFAULTS }; }
}
function saveSettings(s) { try { window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch (e) { /* private mode: settings last for the session */ } }

const NEAR = 1.0; // metres: lines this close to a plate are listed with it
const EMPTY_SHAPE = { box: { min: [0, 0, 0], max: [0, 0, 0] }, center: [0, 0, 0], ends: null, radius: 0, length: 0 };
const sysNames = (code) => { const s = systemInfo(code); return [s.fr, s.en, BG[s.fr]].filter(Boolean); };
const sysName = (lang, code) => { const s = systemInfo(code); return pick(lang, s.fr, s.en); };

// What a selection is made of: its pieces in order, and what the safety panel needs.
function describe(model, sel, tol, shapeFor, boxFor) {
  if (sel.kind === 'line') {
    const l = model.lines.get(sel.id);
    if (!l) return null;
    const route = orderSegments(l.items.map((it) => ({ id: it.id, seq: it.seq, ...(shapeFor(it) || EMPTY_SHAPE) })), { tol });
    const items = route.order.map((id) => model.byId.get(id));
    const sys = systemInfo(l.system);
    const pens = items.filter((it) => it.penetration);
    const lengths = new Map(items.map((it) => [it.id, shapeFor(it) || EMPTY_SHAPE]));
    return {
      kind: 'line', key: 'line:' + l.id, id: l.id, title: l.id, sys, items, route, pens,
      stops: traversal(items), length: routeLength(items, lengths),
      dn: [...new Set(items.filter((it) => it.type === 'pipe').map((it) => it.diameter).filter((d) => d != null))].sort((x, y) => y - x),
      valves: items.filter((it) => it.type === 'valve'),
      subjects: [l.id, ...pens.map((p) => p.through).filter(Boolean)],
      sensitive: sys.sensitive, sensitiveLines: sys.sensitive ? [{ id: l.id, system: l.system }] : [],
    };
  }
  if (sel.kind === 'system') {
    const s = model.systems.get(sel.id);
    if (!s) return null;
    const sys = systemInfo(s.code), lines = s.lines.map((id) => model.lines.get(id)).filter(Boolean);
    return {
      kind: 'system', key: 'system:' + s.code, id: s.code, title: s.code, sys, lines, items: lines.flatMap((l) => l.items),
      subjects: lines.map((l) => l.id), sensitive: sys.sensitive, sensitiveLines: sys.sensitive ? lines.map((l) => ({ id: l.id, system: l.system })) : [],
    };
  }
  const p = model.byId.get(sel.id);
  if (!p || !p.mark) return null;
  const pb = boxFor(p), mk = normKey(p.mark);
  const through = model.items.filter((it) => it.line && it.through && normKey(it.through) === mk);
  const near = new Map();
  if (pb) model.lines.forEach((l) => {
    let best = Infinity;
    for (const it of l.items) { const b = boxFor(it); if (b) best = Math.min(best, boxGap(pb, b)); if (best === 0) break; }
    if (best <= NEAR) near.set(l.id, { line: l, gap: best });
  });
  through.forEach((it) => near.set(it.line, { line: model.lines.get(it.line), gap: 0 }));
  const nearLines = [...near.values()].filter((x) => x.line).sort((x, y) => x.gap - y.gap || x.line.id.localeCompare(y.line.id));
  const sensitiveLines = nearLines.filter((x) => systemInfo(x.line.system).sensitive).map((x) => ({ id: x.line.id, system: x.line.system }));
  return { kind: 'plate', key: 'plate:' + p.id, id: p.id, title: p.mark, item: p, items: [p], through, nearLines, subjects: [p.mark], sensitive: sensitiveLines.length > 0, sensitiveLines };
}

// Steps of the A→Z walk-through: every piece but flanges, with a jump where a branch starts.
function tourSteps(view, shapeFor) {
  const starts = new Set(view.route.runs.slice(1).map((r) => r.ids[0]));
  const out = [];
  let jump = false, prev = null;
  view.items.forEach((it) => {
    if (starts.has(it.id)) jump = true;
    if (it.type === 'flange') return;
    const s = shapeFor(it);
    if (!s) return;
    const far = prev && dist(prev.center, s.center) > prev.length / 2 + s.length / 2 + 0.6;
    out.push({ id: it.id, center: s.center, jump: out.length > 0 && (jump || far), hold: it.type === 'valve' || it.penetration });
    jump = false; prev = s;
  });
  return out;
}

// Before a selection, the name of each line on its longest pipe, up to a dozen lines.
function lineMarks(model, shapeFor) {
  if (!model || model.lines.size > 12) return [];
  return [...model.lines.values()].map((l) => {
    const best = l.items.filter((it) => it.type === 'pipe').map(shapeFor).filter(Boolean).sort((a, b) => b.length - a.length)[0];
    return best ? { text: l.id, pos: best.center } : null;
  }).filter(Boolean);
}

// Labels on the model: A and Z at the ends of a line, the name of each line of a system.
function marksFor(view, shapeFor) {
  if (view.kind === 'plate') { const s = shapeFor(view.item); return s ? [{ text: view.title, pos: s.center }] : []; }
  if (view.kind === 'system') return view.lines.slice(0, 24).map((l) => { const s = shapeFor(l.items[Math.floor(l.items.length / 2)]); return s ? { text: l.id, pos: s.center } : null; }).filter(Boolean);
  const run = view.route.runs[0] ? view.route.runs[0].ids : view.items.map((it) => it.id);
  const byId = new Map(view.items.map((it) => [it.id, it]));
  // The free end of the first (or last) piece: the end away from its neighbour.
  const tip = (id, nextId) => {
    const s = shapeFor(byId.get(id));
    if (!s) return null;
    if (!s.ends || !nextId) return s.center;
    const o = shapeFor(byId.get(nextId)), c = o ? o.center : s.center;
    return dist(s.ends[0], c) > dist(s.ends[1], c) ? s.ends[0] : s.ends[1];
  };
  const a = tip(run[0], run[1]), z = tip(run[run.length - 1], run[run.length - 2]);
  return [a && { text: 'A', pos: a, tone: 'a' }, z && run.length > 1 && { text: 'Z', pos: z, tone: 'z' }].filter(Boolean);
}

/** `bar` and `side`: where the search and the panel go on a wide screen (the bar and the inspector of the plan). */
export default function PipingView({ bar = null, side = null }) {
  const { ship, a, lang, tx, canEdit, actions, openZone } = useApp();
  const compact = useIsCompact();
  const palette = usePalette();
  const [settings, setSettings] = useState(readSettings);
  const [source, setSource] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [failed, setFailed] = useState(false);
  const [sel, setSel] = useState(null);
  const [cur, setCur] = useState(null);
  const [tour, setTour] = useState(null);
  const [query, setQuery] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const mountRef = useRef(null), viewer = useRef(null), fileRef = useRef(null), cb = useRef({});

  // The 3D view, created once. Without WebGL the rest of the module still works.
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return undefined;
    let v;
    try {
      v = new PipeViewer(el, {
        reducedMotion: prefersReducedMotion(),
        onPick: (it) => cb.current.pick(it),
        onTourStep: (i) => setTour((t) => (t ? { ...t, i } : t)),
        onTourState: (playing) => setTour((t) => (t ? { ...t, playing } : t)),
      });
    } catch (e) { setFailed(true); return undefined; }
    viewer.current = v;
    return () => { v.dispose(); viewer.current = null; };
  }, []);
  // The scene is drawn in the palette's colours (pipe3d.js reads the tokens): repaint when it changes.
  useEffect(() => { const v = viewer.current; if (v) v.setPalette(); }, [palette]);

  // The demo section by default; a model's memory is freed when another one replaces it.
  useEffect(() => { setSource({ ...buildDemoModel(), name: null, demo: true, scaled: 1 }); }, []);
  useEffect(() => () => { if (source) source.dispose(); }, [source]);

  const model = useMemo(() => (source ? classifyModel(source.root, { linePattern: settings.linePattern, platePattern: settings.platePattern }) : null),
    [source, settings.linePattern, settings.platePattern]);
  // Shapes and boxes, measured once per piece when first needed; a new model starts a new cache.
  const cache = useMemo(() => ({ shapes: new Map(), boxes: new Map() }), [model]); // eslint-disable-line react-hooks/exhaustive-deps
  const shapeFor = (it) => {
    if (!it) return null;
    if (!cache.shapes.has(it.id)) cache.shapes.set(it.id, shapeOf(worldPoints(it.meshes)));
    return cache.shapes.get(it.id);
  };
  const boxFor = (it) => {
    if (!cache.boxes.has(it.id)) cache.boxes.set(it.id, itemBox(it.meshes));
    return cache.boxes.get(it.id);
  };
  const index = useMemo(() => (model ? buildSearchIndex(model, sysNames) : []), [model]);
  const view = useMemo(() => (model && sel ? describe(model, sel, settings.tol, shapeFor, boxFor) : null), [model, sel, settings.tol]); // eslint-disable-line react-hooks/exhaustive-deps
  const report = useMemo(() => (view ? safetyReport({
    items: view.items, subjects: view.subjects, sensitive: view.sensitive, sensitiveLines: view.sensitiveLines,
    ship, a, zoneCompartments: zoneCompartmentNames, roomKind: (n) => roomKindByName(ship, n), modelCompartments: model.compartments,
  }) : null), [view, ship, a, model]);

  useEffect(() => { const v = viewer.current; if (v) v.setModel(source ? source.root : null, model ? model.byMesh : null); }, [source]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const v = viewer.current; if (v && model) v.setIndex(model.byMesh); }, [model]);

  // A new selection: light it up, fly to it, stop any walk-through.
  const viewRef = useRef(null), searchRef = useRef(null);
  viewRef.current = view;
  const selKey = view ? view.key : '';
  useEffect(() => {
    const v = viewer.current, vw = viewRef.current;
    setTour(null); setCur(null);
    // On a phone the sheet covers the lower part of the screen: bring the search and the 3D view above it.
    if (compact && vw && searchRef.current) searchRef.current.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    if (!v) return;
    v.stopTour();
    v.resize();
    v.highlight(vw ? vw.items : null, vw && vw.sys ? vw.sys.color : null);
    if (vw) v.focusItems(vw.items);
  }, [selKey, model]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const v = viewer.current; if (v) v.setMarks(view ? marksFor(view, shapeFor) : lineMarks(model, shapeFor)); }, [view, model]); // eslint-disable-line react-hooks/exhaustive-deps
  const curId = tour ? tour.steps[tour.i].id : cur;
  useEffect(() => {
    const v = viewer.current;
    if (!v || !model) return;
    const it = curId ? model.byId.get(curId) : null;
    v.setCurrent(it ? [it] : []);
  }, [curId, model]);

  cb.current.pick = (it) => {
    if (it.line) {
      if (sel && sel.kind === 'line' && sel.id === it.line) focusItem(it);
      else { setSel({ kind: 'line', id: it.line }); setQuery(it.line); }
    } else if (it.mark) { setSel({ kind: 'plate', id: it.id }); setQuery(it.mark); }
  };
  function choose(e) { setSel({ kind: e.kind, id: e.id }); setQuery(e.label); }
  function clearSel() { setSel(null); setQuery(''); }
  function focusItem(it) {
    if (tour && viewer.current) { viewer.current.stopTour(); setTour(null); }
    setCur(it.id);
    if (viewer.current) viewer.current.focusItems([it], { close: true });
  }
  function focusIds(ids) {
    if (!model || !viewer.current) return;
    if (tour) { viewer.current.stopTour(); setTour(null); }
    const items = ids.map((id) => model.byId.get(id)).filter(Boolean);
    setCur(items.length === 1 ? items[0].id : null);
    viewer.current.focusItems(items, { close: items.length === 1 });
  }
  function startTour() {
    const v = viewer.current;
    if (!v || !view || view.kind !== 'line') return;
    const steps = tourSteps(view, shapeFor);
    if (!steps.length) return;
    setTour({ steps, i: 0, playing: true });
    v.startTour(steps);
  }
  function stopTour() { if (viewer.current) viewer.current.stopTour(); setTour(null); }

  async function onFiles(e) {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    if (!files.length) return;
    setBusy(true); setError(null);
    try {
      const m = await loadModelFiles(files);
      setSel(null); setQuery('');
      setSource({ ...m, demo: false });
    } catch (err) {
      setError({ code: err.code || 'parse', detail: err.detail || String((err && err.message) || err) });
    } finally { setBusy(false); }
  }
  function backToDemo() { setSel(null); setQuery(''); setError(null); setSource({ ...buildDemoModel(), name: null, demo: true, scaled: 1 }); }
  function applySettings(s) { setSettings(s); saveSettings(s); }

  const errText = error ? {
    'no-model': tx('Choisissez un fichier .glb, ou un .gltf avec son .bin et ses textures.', 'Choose a .glb file, or a .gltf with its .bin and textures.'),
    missing: tx('Fichiers manquants : ', 'Missing files: ') + error.detail + tx('. Sélectionnez-les en même temps que le .gltf.', '. Select them together with the .gltf.'),
    draco: tx('Ce modèle est compressé en Draco, qui n’est pas pris en charge : exportez-le sans compression ou en meshopt.', 'This model uses Draco compression, which is not supported: export it uncompressed or with meshopt.'),
    ktx2: tx('Les textures KTX2 ne sont pas prises en charge : exportez-les en PNG ou JPEG.', 'KTX2 textures are not supported: export them as PNG or JPEG.'),
    parse: tx('Fichier illisible : ', 'Unreadable file: ') + error.detail,
  }[error.code] || error.detail : null;
  const empty = model && !model.lines.size && !model.plates.length;
  const tourStep = tour ? model && model.byId.get(tour.steps[tour.i].id) : null;
  const panelProps = { view, report, model, lang, tx, canEdit, actions, openZone, curId, focusItem, focusIds, onSelect: (s) => { setSel(s); setQuery(s.kind === 'line' || s.kind === 'system' ? s.id : ''); }, startTour, tour, tol: settings.tol };

  // What is shown: in the bar on a phone, in the corner of the view on a wide screen.
  const name = <p className="pp-src">{source ? (source.demo ? tx('Démo : tronçon de navire fictif', 'Demo: fictitious hull section') : source.name) : '…'}{source && source.scaled !== 1 ? <small>{tx('Modèle en millimètres, affiché en mètres.', 'Model in millimetres, shown in metres.')}</small> : null}</p>;
  const search = (
    <>
      <SearchBox index={index} value={query} onChange={(v) => { setQuery(v); if (!v) setSel(null); }} onPick={choose} lang={lang} tx={tx} />
      {compact ? name : <span className="grow" />}
      <button type="button" className="btn" onClick={() => fileRef.current && fileRef.current.click()} disabled={busy}>{tx('Importer un modèle', 'Import a model')}</button>
      <button type="button" className="icon-btn" onClick={() => setShowSettings(true)} aria-label={tx('Réglages du module', 'Module settings')}><SlidersHorizontal size={16} aria-hidden="true" /></button>
      <input ref={fileRef} type="file" hidden multiple accept=".glb,.gltf,.bin,.png,.jpg,.jpeg,.webp,model/gltf-binary,model/gltf+json" onChange={onFiles} />
    </>);

  return (
    <div className={'pp' + (compact && view ? ' with-sel' : '')}>
      <div className="pp-main">
        {compact ? <div className="pp-bar" ref={searchRef}>{search}</div> : bar && createPortal(search, bar)}
        {errText && <div className="pp-note stop" role="alert"><Mark kind="stop" /><div><strong>{tx('Import impossible', 'Import failed')}</strong><p>{errText}</p></div></div>}
        {empty && <div className="pp-note" role="status"><Mark kind="warn" /><div><strong>{tx('Aucune ligne ni tôle reconnue', 'No line or plate recognised')}</strong><p>{tx('Vérifiez les attributs des objets, ou le format des noms dans les réglages.', 'Check the objects’ attributes, or the name format in the settings.')}</p></div></div>}
        <div className="v3-view pp-stage">
          <div className="scene" ref={mountRef} role="img" aria-label={view ? tx('Vue 3D : ', '3D view: ') + view.title + tx(' en surbrillance', ' highlighted') : tx('Vue 3D du modèle', '3D view of the model')} />
          {failed && <div className="scene-fail">{tx('La vue 3D n’est pas disponible sur cet appareil. La recherche et le panneau de sécurité restent utilisables.', '3D isn’t available on this device. Search and the safety panel still work.')}</div>}
          {!compact && name}
          {!failed && (
            <div className="v3-tools">
              <button type="button" className="btn" onClick={() => { const v = viewer.current; if (!v) return; if (view) v.focusItems(view.items); else v.fitAll(); }}>{tx('Recentrer', 'Recentre')}</button>
              {view && <button type="button" className="btn" onClick={() => viewer.current && viewer.current.fitAll()}>{tx('Tout le modèle', 'Whole model')}</button>}
            </div>)}
          {busy && <div className="pp-busy" role="status">{tx('Lecture du modèle…', 'Reading the model…')}</div>}
          {tour && (
            <div className="pp-tour" role="group" aria-label={tx('Parcours A→Z', 'A→Z walk-through')}>
              <button type="button" className="icon-btn" onClick={() => viewer.current.stepTour(-1)} disabled={tour.i === 0} aria-label={tx('Pièce précédente', 'Previous piece')}><SkipBack size={15} aria-hidden="true" /></button>
              <button type="button" className="icon-btn" onClick={() => (tour.playing ? viewer.current.pauseTour() : viewer.current.resumeTour())} aria-label={tour.playing ? tx('Pause', 'Pause') : tx('Reprendre', 'Resume')}>{tour.playing ? <Pause size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}</button>
              <button type="button" className="icon-btn" onClick={() => viewer.current.stepTour(1)} disabled={tour.i >= tour.steps.length - 1} aria-label={tx('Pièce suivante', 'Next piece')}><SkipForward size={15} aria-hidden="true" /></button>
              <span className="tx"><b>{tourStep ? tourStep.name : ''}</b><small>{tourStep ? place(tourStep, tx) : ''}</small></span>
              <span className="num">{tour.i + 1}/{tour.steps.length}</span>
              <button type="button" className="icon-btn" onClick={stopTour} aria-label={tx('Arrêter le parcours', 'Stop the walk-through')}><X size={15} aria-hidden="true" /></button>
              <i className="pp-run" style={{ transform: `scaleX(${(tour.i + 1) / tour.steps.length})` }} aria-hidden="true" />
            </div>)}
        </div>
        {compact && !view && model && <LinesPanel model={model} lang={lang} tx={tx} onSelect={panelProps.onSelect} />}
      </div>

      {!compact && side && createPortal(<div className="pane-b">{view ? <SelectionPanel {...panelProps} onClose={clearSel} /> : model ? <LinesPanel model={model} lang={lang} tx={tx} onSelect={panelProps.onSelect} /> : null}</div>, side)}

      {compact && view && (
        <Sheet nonmodal detent detentHeight="40dvh" className="pp-sheet" icon={<SelPlate view={view} report={report} size="md" />} label={selTitle(view, lang)} title={<span className="zp-t">{selSub(view, lang, tx)}</span>}
          closeLabel={tx('Fermer', 'Close')} onClose={clearSel}>
          <SelectionPanel {...panelProps} inSheet />
        </Sheet>)}

      {showSettings && <SettingsSheet settings={settings} source={source} tx={tx} onApply={applySettings} onDemo={backToDemo} onClose={() => setShowSettings(false)} />}
    </div>
  );
}

// Deck, compartment and frame of a piece, for one line of text.
function place(it, tx) {
  return [...new Set([it.compartment, it.deck])].concat(it.frame ? tx('couple ', 'frame ') + it.frame : null).filter(Boolean).join(', ');
}
function selSub(view, lang, tx) {
  if (view.kind === 'line') return sysName(lang, view.sys.code) + (view.sys.sensitive ? ', ' + tx('ligne sensible', 'sensitive line') : '');
  if (view.kind === 'system') return sysName(lang, view.sys.code) + ', ' + view.lines.length + ' ' + tx(view.lines.length > 1 ? 'lignes' : 'ligne', view.lines.length > 1 ? 'lines' : 'line');
  return [view.item.type === 'stiffener' ? tx('Renfort', 'Stiffener') : tx('Tôle', 'Plate'), view.item.compartment].filter(Boolean).join(', ');
}

const selTitle = (view, lang) => (view.kind === 'system' ? sysName(lang, view.sys.code) : view.title);

// The key of a piping system: its pipe marking after ISO 14726 (systems.js), the main colour with the
// additional colour band in the middle where the system has one. `run`: across the panel, as round the pipe.
function BandKey({ code, run }) {
  const s = systemInfo(code);
  return <span className={'pp-band' + (run ? ' run' : '')} style={{ '--c': s.color, '--c2': s.band || s.color }} aria-hidden="true" />;
}
// The key of a plate: a plate in section; a stiffener stands on it.
function PlateKey({ type }) {
  return <span className={'pp-plate' + (type === 'stiffener' ? ' stf' : '')} aria-hidden="true" />;
}
// The mark of the selection as it is on board, with the sign of its worst alert.
function SelPlate({ view, report, size }) {
  const al = report ? report.alerts : [];
  return <Plate text={view.kind === 'system' ? view.sys.code : view.title} size={size} tone={al.some((x) => x.level === 'danger') ? 'stop' : al.length ? 'warn' : ''} />;
}

// ---------- search ----------
function SearchBox({ index, value, onChange, onPick, lang, tx }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const hits = useMemo(() => suggest(index, value, 8), [index, value]);
  const listId = 'pp-suggest';
  const show = open && value.trim() !== '';
  const choose = (h) => { onPick(h); setOpen(false); };
  function onKey(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((i) => Math.min(hits.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') { if (show && hits[active]) { e.preventDefault(); choose(hits[active]); } }
    else if (e.key === 'Escape') { if (show) { e.preventDefault(); setOpen(false); } }
  }
  const detail = (h) => {
    if (h.kind === 'line') return sysName(lang, h.system) + ', ' + h.count + ' ' + tx('pièces', 'pieces');
    if (h.kind === 'system') return tx('Système', 'System') + colon(lang) + sysName(lang, h.id) + ', ' + h.count + ' ' + tx(h.count > 1 ? 'lignes' : 'ligne', h.count > 1 ? 'lines' : 'line');
    return (h.type === 'stiffener' ? tx('Renfort', 'Stiffener') : tx('Tôle', 'Plate')) + (h.compartment ? ', ' + h.compartment : '');
  };
  return (
    <div className="pp-search">
      <Search size={16} aria-hidden="true" />
      <input className="input" type="search" role="combobox" aria-label={tx('Rechercher une ligne, un système ou une tôle', 'Search a line, a system or a plate')}
        aria-expanded={show && hits.length > 0} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={show && hits[active] ? listId + '-' + active : undefined}
        value={value} placeholder={tx('Ligne, système ou tôle : BW-101, ballast, PL-1012', 'Line, system or plate: BW-101, ballast, PL-1012')}
        onChange={(e) => { onChange(e.target.value); setActive(0); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKey}
        autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="search" />
      {show && hits.length > 0 && (
        <ul className="pp-list" id={listId} role="listbox" aria-label={tx('Suggestions', 'Suggestions')}>
          {hits.map((h, i) => (
            <li key={h.kind + ':' + h.id} id={listId + '-' + i} role="option" aria-selected={i === active} className="pp-opt"
              onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => choose(h)}>
              <span className="pp-key">{h.kind === 'plate' ? <PlateKey type={h.type} /> : <BandKey code={h.kind === 'system' ? h.id : h.system} />}</span>
              <span className="id">{h.label}</span>
              <span className="det">{detail(h)}</span>
            </li>))}
        </ul>)}
      {show && !hits.length && <div className="pp-list pp-none" role="status">{tx('Aucun résultat', 'No match')}</div>}
    </div>
  );
}

// ---------- panels ----------
// A section of the inspector: its head, then its rows.
function Sec({ title, count, aside, children }) {
  return (
    <section>
      <div className="pane-h"><h3>{title}</h3>{count != null && <span className="n">{count}</span>}{aside && <span className="aside">{aside}</span>}</div>
      {children}
    </section>);
}
const Facts = ({ rows }) => rows.filter(Boolean).map(([k, v]) => <div key={k} className="kv"><span className="k">{k}</span><span className="v">{v}</span></div>);

// Before a selection: the model's systems (the colour legend of its pipes) and its line list.
function LinesPanel({ model, lang, tx, onSelect }) {
  const lines = [...model.lines.values()];
  const systems = [...model.systems.values()].filter((s) => s.code);
  const stiff = model.plates.filter((p) => p.type === 'stiffener').length;
  const shown = lines.slice(0, 30);
  // French puts 0 and 1 in the singular; English and Bulgarian only 1.
  const count = (n, frOne, frMany, enOne, enMany) => n + ' ' + tx((lang === 'bi' ? n <= 1 : n === 1) ? frOne : frMany, n === 1 ? enOne : enMany);
  // The largest nominal diameter of a line, as a line list gives it.
  const dn = (l) => { const d = l.items.filter((it) => it.type === 'pipe' && it.diameter != null).map((it) => it.diameter); return d.length ? Math.max(...d) : null; };
  return (
    <div className="pp-insp">
      {systems.length > 0 && (
        <Sec title={tx('Systèmes', 'Systems')} count={systems.length}>
          {systems.map((s) => {
            const info = systemInfo(s.code);
            return (
              <button key={s.code} type="button" className="ln" onClick={() => onSelect({ kind: 'system', id: s.code })}>
                <BandKey code={s.code} /><span className="tx">{pick(lang, info.fr, info.en)}</span>
                {info.sensitive && <span className="status"><Mark kind="warn" />{tx('Sensible', 'Sensitive')}</span>}
                <span className="at pp-code">{s.code}</span>
              </button>);
          })}
        </Sec>)}
      {lines.length > 0 && (
        <Sec title={tx('Lignes', 'Lines')} count={lines.length}>
          <table className="tbl pp-tbl">
            <thead><tr><th>{tx('Ligne', 'Line')}</th><th>{tx('Système', 'System')}</th><th className="r">DN</th><th className="r">{tx('Pièces', 'Pieces')}</th></tr></thead>
            <tbody>
              {shown.map((l) => {
                const d = dn(l);
                return (
                  <tr key={l.id} className="go" onClick={() => onSelect({ kind: 'line', id: l.id })}>
                    <td><button type="button" className="row-btn" onClick={(e) => { e.stopPropagation(); onSelect({ kind: 'line', id: l.id }); }}><Plate text={l.id} size="sm" /></button></td>
                    <td>{sysName(lang, l.system)}</td>
                    <td className="r num">{d != null ? fmtNum(d, lang) : '—'}</td>
                    <td className="r num">{l.items.length}</td>
                  </tr>);
              })}
            </tbody>
          </table>
          {lines.length > shown.length && <p className="empty">{tx('Les 30 premières lignes. Les autres se trouvent par la recherche.', 'The first 30 lines. Find the others with the search.')}</p>}
        </Sec>)}
      <p className="pane-note">{count(lines.length, 'ligne', 'lignes', 'line', 'lines')}, {count(model.plates.length - stiff, 'tôle', 'tôles', 'plate', 'plates')}, {count(stiff, 'renfort', 'renforts', 'stiffener', 'stiffeners')}. {tx('Tapez le nom d’une ligne, d’un système ou d’une tôle, ou touchez une pièce du modèle.', 'Type the name of a line, a system or a plate, or tap a piece of the model.')}</p>
    </div>
  );
}

function SelectionPanel(p) {
  const { view, report, lang, tx, inSheet, onClose } = p;
  // Another line or plate: show its panel from the top, alerts first.
  const ref = useRef(null);
  useEffect(() => { const box = ref.current && ref.current.closest('.pane-b, .sheet-body'); if (box) box.scrollTop = 0; }, [view.key]);
  return (
    <div className={'pp-insp' + (inSheet ? ' in-sheet' : '')} ref={ref}>
      {!inSheet && (
        <div className="zp-head">
          <SelPlate view={view} report={report} size="lg" />
          <button type="button" className="icon-btn" onClick={onClose} aria-label={tx('Fermer', 'Close')}><X size={18} aria-hidden="true" /></button>
          <h2>{selSub(view, lang, tx)}</h2>
        </div>)}
      {view.sys && <BandKey code={view.sys.code} run />}
      {report && <SafetySections {...p} />}
      {view.kind === 'line' && <LineSections {...p} />}
      {view.kind === 'plate' && <PlateSections {...p} />}
      {view.kind === 'system' && <SystemSections {...p} />}
    </div>
  );
}

const q = (tx, s) => tx('« ', '“') + s + tx(' »', '”');

// One alert: the sign's mark, what is wrong and what to do, and the zone behind it.
function AlertRow({ al, view, lang, tx, openZone }) {
  let title, text;
  const where = al.comp ? tx(' dans ', ' in ') + al.comp.name : '';
  const state = al.live ? tx('en cours', 'in progress') : tx('prévu', 'planned');
  if (al.code === 'hot-sensitive') {
    title = al.onSubject ? (view.kind === 'plate' ? tx('Travail à chaud sur cette tôle', 'Hot work on this plate') : tx('Travail à chaud sur cette ligne', 'Hot work on this line')) : tx('Travail à chaud près d’une ligne sensible', 'Hot work near a sensitive line');
    const lines = al.lines.map((l) => l.id + ' (' + sysName(lang, l.system).toLowerCase() + ')').join(', ');
    text = q(tx, zoneTitle(al.zone, lang)) + ' ' + state + where + '. ' + (lines ? tx('Lignes sensibles : ', 'Sensitive lines: ') + lines + '. ' : '')
      + tx('Vidanger, dégazer et consigner avant tout point chaud.', 'Drain, gas-free and lock out before any hot work.');
  } else if (al.code === 'hot-on-line') {
    title = view.kind === 'plate' ? tx('Travail à chaud sur cette tôle', 'Hot work on this plate') : tx('Travail à chaud sur cette ligne', 'Hot work on this line');
    text = q(tx, zoneTitle(al.zone, lang)) + ' ' + state + where + '. ' + tx('Vérifiez le permis de feu et le fire watch.', 'Check the hot work permit and the fire watch.');
  } else if (al.code === 'valves-open') {
    title = al.count + ' ' + tx(al.count > 1 ? 'vannes non consignées' : 'vanne non consignée', al.count > 1 ? 'valves not locked out' : 'valve not locked out');
    text = tx('Un travail à chaud est en cours : consignez les vannes de la ligne.', 'Hot work is in progress: lock out the line’s valves.');
  } else {
    title = al.comp.name + tx(' : espace confiné sans test de gaz valide', ': confined space without a valid gas test');
    text = tx('Test de gaz obligatoire avant toute entrée.', 'A gas test is required before anyone enters.');
  }
  const stop = al.level === 'danger';
  return (
    <div className={'pp-alert ' + (stop ? 'stop' : 'warn')}>
      <Mark kind={stop ? 'stop' : 'warn'} />
      <div className="tx">
        <strong>{title}</strong>
        <p>{text}</p>
        {al.zone && <button type="button" className="btn sm" onClick={() => openZone(al.zone.id)}>{tx('Voir la zone', 'Open the zone')}</button>}
      </div>
    </div>
  );
}

// A hot work permit: valid reads as a mark and a word; expired and missing are tags, as on the board.
function permitState(state, tx) {
  if (state === 'ok') return <span className="status"><Mark kind="ok" />{tx('Valide', 'Valid')}</span>;
  if (state === 'expired') return <Chip tone="danger">{tx('Expiré', 'Expired')}</Chip>;
  return <Chip tone="warn">{tx('Manquant', 'Missing')}</Chip>;
}
const REASONS = {
  model: ['marqué confiné dans le modèle', 'marked confined in the model'],
  room: ['citerne ou vide du plan', 'tank or void on the plan'],
  name: ['d’après son nom', 'by its name'],
  zone: ['zone confinée de l’app', 'confined zone in the app'],
};

function SafetySections({ view, report, lang, tx, canEdit, actions, openZone, curId, focusItem }) {
  const danger = report.alerts.some((x) => x.level === 'danger');
  const kindWord = view.kind === 'plate' ? tx('de part et d’autre de la tôle', 'on both sides of the plate') : tx('dans l’ordre du parcours', 'in route order');
  const n = report.alerts.length;
  return (<>
    <Sec title={tx('Sécurité', 'Safety')} aside={n ? <span className="status"><Mark kind={danger ? 'stop' : 'warn'} />{n} {tx(n > 1 ? 'alertes' : 'alerte', n > 1 ? 'alerts' : 'alert')}</span> : <span className="status ok"><Mark kind="ok" />{tx('Aucune alerte', 'No alert')}</span>}>
      {report.alerts.map((al, i) => <AlertRow key={i} al={al} view={view} lang={lang} tx={tx} openZone={openZone} />)}
      {!n && <p className="empty">{tx('Aucun travail à chaud ni espace confiné sans test sur cette sélection.', 'No hot work, and no confined space without a test, on this selection.')}</p>}
    </Sec>

    <Sec title={tx('Compartiments', 'Compartments')} aside={kindWord}>
      {!report.compartments.length && <p className="empty">{tx('Le modèle n’indique pas de compartiment pour ces pièces.', 'The model gives no compartment for these pieces.')}</p>}
      {report.compartments.map((c) => {
        const tests = c.zones.filter((z) => z.zi && z.zi.atmo && z.zi.atmo.last).sort((x, y) => y.zi.atmo.last - x.zi.atmo.last);
        const last = tests[0];
        const gas = last ? tx('Dernier test de gaz : ', 'Last gas test: ') + fmtClock(last.zi.atmo.last, lang) + (last.zi.atmo.state === 'ok' ? tx(', valide', ', valid') : tx(', en retard', ', overdue'))
          : c.confined ? tx('Aucun test de gaz enregistré', 'No gas test recorded') : null;
        return (
          <div key={c.key}>
            <div className="ln">
              <span className="pp-key">{c.confined && <HazardTile type="confined" />}</span>
              <span className="tx"><b>{c.name}</b><small>{[c.confined ? tx('Espace confiné', 'Confined space') + ' (' + c.reasons.map((r) => tx(REASONS[r][0], REASONS[r][1])).join(', ') + ')' : null, gas].filter(Boolean).join('. ') || tx('Pas d’espace confiné', 'Not a confined space')}</small></span>
              {c.confined && last && (last.zi.atmo.state === 'ok' ? <span className="status"><Mark kind="ok" />{tx('Test OK', 'Test OK')}</span> : <Chip tone="danger">{tx('Test en retard', 'Test overdue')}</Chip>)}
            </div>
            {c.zones.map((z) => (
              <button key={z.zone.id} type="button" className="ln pp-zone" onClick={() => openZone(z.zone.id)}>
                <HazardTile type={z.zone.type} />
                <span className="tx">{zoneTitle(z.zone, lang)}<small>{pick(lang, STATUS[z.zone.status].fr, STATUS[z.zone.status].en)}{z.zone.company ? ', ' + z.zone.company : ''}</small></span>
              </button>))}
          </div>);
      })}
    </Sec>

    <Sec title={tx('Permis de feu', 'Hot work permits')}>
      {!report.permits.length && <p className="empty">{tx('Aucun travail à chaud prévu ou en cours à ces endroits.', 'No hot work planned or in progress in these places.')}</p>}
      {report.permits.map((x) => (
        <button key={x.zone.id} type="button" className="ln" onClick={() => openZone(x.zone.id)}>
          <span className="pp-key"><HazardTile type="hot" /></span>
          <span className="tx">{zoneTitle(x.zone, lang)}<small>{[x.comp ? x.comp.name : x.onSubject ? tx('Sur la sélection', 'On the selection') : null, x.deck.name, pick(lang, STATUS[x.zone.status].fr, STATUS[x.zone.status].en)].filter(Boolean).join(', ')}</small></span>
          {permitState(x.state, tx)}
        </button>))}
    </Sec>

    {view.kind !== 'plate' && (
      <Sec title={tx('Vannes à consigner', 'Valves to lock out')} count={report.valves.filter((x) => x.lock).length + '/' + report.valves.length}>
        {!report.valves.length && <p className="empty">{tx('Aucune vanne sur cette sélection.', 'No valve on this selection.')}</p>}
        {report.valves.map(({ item, lock }) => (
          <div key={item.id} className={'ln pp-valve' + (curId === item.id ? ' on' : '')}>
            <button type="button" className="pp-hit" onClick={() => focusItem(item)} aria-label={item.name + ', ' + tx('voir sur le modèle', 'show on the model')}>
              <span className="pp-key"><Mark kind={lock ? 'ok' : 'warn'} /></span>
              <span className="tx"><b>{item.name}</b><small>{lock ? tx('Consignée', 'Locked out') + (lock.by ? tx(' par ', ' by ') + lock.by : '') + ', ' + fmtClock(lock.at, lang) : tx('Non consignée', 'Not locked out')}{item.compartment ? ', ' + item.compartment : ''}</small></span>
            </button>
            {canEdit && (lock
              ? <button type="button" className="btn sm" onClick={() => actions.unlockValve(lock.id)}>{tx('Déconsigner', 'Release')}</button>
              : <button type="button" className="btn sm" onClick={() => actions.lockValve({ valve: item.name, line: item.line })}>{tx('Consigner', 'Lock out')}</button>)}
          </div>))}
        {!canEdit && report.valves.length > 0 && <p className="empty">{tx('La consignation est réservée à la coordination.', 'Lockouts are for the site coordination only.')}</p>}
      </Sec>)}
  </>);
}

function frames(f, tx) {
  if (!f) return null;
  return f[0] === f[1] ? tx('couple ', 'frame ') + f[0] : tx('couples ', 'frames ') + f[0] + '–' + f[1];
}

function LineSections({ view, lang, tx, curId, focusItem, focusIds, startTour, tour, tol }) {
  const r = view.route;
  return (<>
    <Sec title={tx('Ligne', 'Line')} aside={view.sys.sensitive && <span className="status"><Mark kind="warn" />{tx('Sensible', 'Sensitive')}</span>}>
      <Facts rows={[
        [tx('Système', 'System'), pick(lang, view.sys.fr, view.sys.en)],
        [tx('Longueur', 'Length'), <span className="num">≈ {fmtNum(view.length, lang, 1)} m</span>],
        [tx('Diamètre', 'Diameter'), view.dn.length ? view.dn.map((d) => 'DN ' + fmtNum(d, lang)).join(', ') : '—'],
        [tx('Pièces', 'Pieces'), <span className="num">{view.items.length}, {view.valves.length} {tx(view.valves.length > 1 ? 'vannes' : 'vanne', view.valves.length > 1 ? 'valves' : 'valve')}</span>],
        [tx('Ordre', 'Order'), r.method === 'seq' ? tx('attribut seq', 'seq attribute') : tx('reconstitué, ± ', 'rebuilt, ± ') + fmtNum(tol * 100, lang) + ' cm'],
      ]} />
      {r.parts > 1 && <p className="empty err-text">{tx('La ligne est en ', 'The line is in ') + r.parts + tx(' morceaux qui ne se touchent pas : augmentez la tolérance dans les réglages ou vérifiez le modèle.', ' pieces that do not touch: raise the tolerance in the settings or check the model.')}</p>}
      {!tour && <div className="pp-act"><button type="button" className="btn block primary" onClick={startTour}>{tx('Parcours A→Z', 'A→Z walk-through')}</button></div>}
    </Sec>

    <Sec title={tx('Parcours', 'Route')} aside={tx('ponts, compartiments, couples', 'decks, compartments, frames')}>
      <ol>
        {view.stops.map((s, i) => (
          <li key={i}>
            <button type="button" className={'ln' + (s.ids.includes(curId) ? ' on' : '')} onClick={() => focusIds(s.ids)}>
              <span className="pp-n" aria-hidden="true">{i + 1}</span>
              <span className="tx">{s.compartment || tx('Compartiment inconnu', 'Unknown compartment')}
                <small>{[s.crossing === 'deck' ? tx('Passage de pont', 'Deck crossing') : s.crossing === 'bulkhead' ? tx('Passage de cloison', 'Bulkhead crossing') : null, s.deck === s.compartment ? null : s.deck, frames(s.frames, tx)].filter(Boolean).join(', ')}</small>
              </span>
              <span className="at">{s.ids.length} {tx(s.ids.length > 1 ? 'pièces' : 'pièce', s.ids.length > 1 ? 'pieces' : 'piece')}</span>
            </button>
          </li>))}
      </ol>
    </Sec>

    {view.pens.length > 0 && (
      <Sec title={tx('Traversées de tôle', 'Plate crossings')} count={view.pens.length}>
        {view.pens.map((it) => (
          <button key={it.id} type="button" className={'ln' + (curId === it.id ? ' on' : '')} onClick={() => focusItem(it)}>
            <PlateKey />
            <span className="tx"><b>{it.through || tx('Tôle non précisée', 'Plate not given')}</b><small>{it.name}{it.deck ? ', ' + it.deck : ''}</small></span>
          </button>))}
      </Sec>)}

    <details className="pp-all">
      <summary className="pane-h"><h3>{tx('Toutes les pièces, dans l’ordre', 'All pieces, in order')}</h3><span className="n">{view.items.length}</span></summary>
      <ol>
        {view.items.map((it) => (
          <li key={it.id}>
            <button type="button" className={'ln' + (curId === it.id ? ' on' : '')} onClick={() => focusItem(it)}>
              <span className="tx"><b>{it.name}</b><small>{[TYPE_LABEL[it.type] ? tx(TYPE_LABEL[it.type][0], TYPE_LABEL[it.type][1]) : it.type, place(it, tx)].filter(Boolean).join(', ')}</small></span>
            </button>
          </li>))}
      </ol>
    </details>
  </>);
}
const TYPE_LABEL = { pipe: ['Tuyau', 'Pipe'], valve: ['Vanne', 'Valve'], flange: ['Bride', 'Flange'], plate: ['Tôle', 'Plate'], stiffener: ['Renfort', 'Stiffener'] };

function PlateSections({ view, lang, tx, onSelect }) {
  const it = view.item;
  return (<>
    <Sec title={it.type === 'stiffener' ? tx('Renfort', 'Stiffener') : tx('Tôle', 'Plate')}>
      <Facts rows={[
        [tx('Épaisseur', 'Thickness'), it.thickness != null ? <span className="num">{fmtNum(it.thickness, lang, 1)} mm</span> : '—'],
        [tx('Pont', 'Deck'), it.deck || '—'],
        [tx('Compartiment', 'Compartment'), it.compartment || '—'],
        it.adjacent ? [tx('Autre côté', 'Other side'), it.adjacent] : null,
        [tx('Couples', 'Frames'), it.frame || '—'],
      ]} />
    </Sec>
    <Sec title={tx('Lignes à moins d’un mètre', 'Lines within one metre')} count={view.nearLines.length || null}>
      {!view.nearLines.length && <p className="empty">{tx('Aucune ligne à proximité.', 'No line nearby.')}</p>}
      {view.nearLines.map(({ line, gap }) => {
        const s = systemInfo(line.system), crosses = view.through.some((x) => x.line === line.id);
        return (
          <button key={line.id} type="button" className="ln" onClick={() => onSelect({ kind: 'line', id: line.id })}>
            <BandKey code={line.system} />
            <span className="tx"><b>{line.id}</b><small>{pick(lang, s.fr, s.en)}, {crosses ? tx('traverse la tôle', 'goes through the plate') : gap < 0.01 ? tx('au contact', 'touching') : '≈ ' + fmtNum(gap * 100, lang) + ' cm'}</small></span>
            {s.sensitive && <span className="status"><Mark kind="warn" />{tx('Sensible', 'Sensitive')}</span>}
          </button>);
      })}
    </Sec>
  </>);
}

function SystemSections({ view, tx, onSelect }) {
  return (
    <Sec title={tx('Lignes du système', 'Lines of the system')} count={view.lines.length} aside={view.sys.sensitive && <span className="status"><Mark kind="warn" />{tx('Sensible', 'Sensitive')}</span>}>
      {view.lines.map((l) => (
        <button key={l.id} type="button" className="ln" onClick={() => onSelect({ kind: 'line', id: l.id })}>
          <span className="tx"><b>{l.id}</b><small>{l.items.length} {tx('pièces', 'pieces')}, {l.items.filter((x) => x.type === 'valve').length} {tx('vannes', 'valves')}</small></span>
        </button>))}
      <p className="empty">{tx('Choisissez une ligne pour son parcours et le parcours A→Z.', 'Pick a line to see its route and the A→Z walk-through.')}</p>
    </Sec>
  );
}

// ---------- settings ----------
function SettingsSheet({ settings, source, tx, onApply, onDemo, onClose }) {
  const [lp, setLp] = useState(settings.linePattern);
  const [pp, setPp] = useState(settings.platePattern);
  const [tol, setTol] = useState(Math.round(settings.tol * 100));
  const e1 = patternError(lp.trim()), e2 = patternError(pp.trim());
  return (
    <Sheet title={tx('Réglages', 'Settings')} sub={tx('Tuyauterie et tôlerie 3D', 'Piping and plating 3D')} closeLabel={tx('Fermer', 'Close')} onClose={onClose} width={520}
      footer={(close) => <><button type="button" className="btn" onClick={close}>{tx('Annuler', 'Cancel')}</button><button type="button" className="btn primary" disabled={!!(e1 || e2)} onClick={() => { onApply({ linePattern: lp.trim(), platePattern: pp.trim(), tol: tol / 100 }); close(); }}>{tx('Appliquer', 'Apply')}</button></>}>
      <div className="form pp-set">
        <div className="field">
          <span className="lbl">{tx('Modèle affiché', 'Model shown')}</span>
          <div className="pp-model">
            <span className="tx">{source && !source.demo ? source.name : tx('Démo : tronçon de navire fictif', 'Demo: fictitious hull section')}</span>
            {source && !source.demo && <button type="button" className="btn sm" onClick={() => { onDemo(); onClose(); }}>{tx('Revenir à la démo', 'Back to the demo')}</button>}
          </div>
          <span className="hint">{tx('Un modèle importé est lu par le navigateur et reste sur cet appareil : rien n’est envoyé sur internet.', 'An imported model is read by the browser and stays on this device: nothing is sent over the internet.')}</span>
        </div>
        <label className="field">
          <span className="lbl">{tx('Nom des lignes (expression régulière)', 'Line names (regular expression)')}</span>
          <input className={'input' + (e1 ? ' err' : '')} value={lp} onChange={(e) => setLp(e.target.value)} placeholder={DEFAULT_LINE_PATTERN} spellCheck={false} autoCapitalize="off" autoCorrect="off" autoComplete="off" />
          {e1 ? <span className="err-text">{e1}</span> : <span className="hint">{tx('Pour les objets sans attributs. Groupes nommés : line, et si besoin part et seq. Exemple : BW-101_SEG03.', 'For objects without attributes. Named groups: line, and if needed part and seq. Example: BW-101_SEG03.')}</span>}
        </label>
        <label className="field">
          <span className="lbl">{tx('Repères des tôles et renforts (expression régulière)', 'Plate and stiffener marks (regular expression)')}</span>
          <input className={'input' + (e2 ? ' err' : '')} value={pp} onChange={(e) => setPp(e.target.value)} placeholder={DEFAULT_PLATE_PATTERN} spellCheck={false} autoCapitalize="off" autoCorrect="off" autoComplete="off" />
          {e2 ? <span className="err-text">{e2}</span> : <span className="hint">{tx('Groupe nommé : mark. Exemples : PL-1012, STF-2004.', 'Named group: mark. Examples: PL-1012, STF-2004.')}</span>}
        </label>
        <label className="field">
          <span className="lbl">{tx('Tolérance de raccordement : ', 'Joining tolerance: ') + tol + ' cm'}</span>
          <input type="range" min="1" max="50" value={tol} onChange={(e) => setTol(Number(e.target.value))} />
          <span className="hint">{tx('Écart maximal entre deux pièces qui se suivent, quand l’ordre est reconstitué par la géométrie (pièces sans attribut seq).', 'Largest gap between two pieces that follow each other, when the order is rebuilt from the geometry (pieces without a seq attribute).')}</span>
        </label>
        <button type="button" className="btn sm" onClick={() => { setLp(''); setPp(''); setTol(5); }}>{tx('Valeurs par défaut', 'Defaults')}</button>
      </div>
    </Sheet>
  );
}
