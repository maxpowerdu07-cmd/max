// Reading a 3D model: which objects are pipe pieces, valves, flanges, plates or stiffeners, and
// which line, system, deck, compartment and frame each belongs to. Attributes come from the glTF
// "extras" (three.js userData), inherited from parent nodes; an object with no attributes of its
// own is read from its name with a configurable regular expression ("BW-101_SEG03").
import { systemCode } from './systems.js';

export const TYPES = ['pipe', 'valve', 'flange', 'plate', 'stiffener'];
const LINE_TYPES = new Set(['pipe', 'valve', 'flange']);
const PLATE_TYPES = new Set(['plate', 'stiffener']);

// Line names: 1 to 4 letters, an optional dash, 2 to 5 digits; then optionally a part code and a
// sequence number ("BW-101_SEG03", "FO-201_VLV02", "SW-401-FLG-1").
export const DEFAULT_LINE_PATTERN = '^(?<line>[A-Z]{1,4}-?\\d{2,5}[A-Z]?)(?:[ _.-]+(?<part>[A-Z]*)[ _.-]?(?<seq>\\d+))?';
// Plates and stiffeners: PL-1001, BHD-12, STF-2004, FB-…, HP-…
export const DEFAULT_PLATE_PATTERN = '^(?<mark>(?:PLT|PL|BHD|STIF|STF|FB|HP)[ _-]?\\d+[A-Z0-9-]*)';

const PART_TYPE = { V: 'valve', VA: 'valve', VLV: 'valve', VALVE: 'valve', VANNE: 'valve', FL: 'flange', FLG: 'flange', FLANGE: 'flange', BR: 'flange', BRIDE: 'flange' };
const STIFFENER_MARK = /^(STIF|STF|FB|HP)/i;

// A type written in the model ("Gate valve", "Coude", "tôle") → one of TYPES, or null.
export function typeFrom(value) {
  if (value == null) return null;
  const t = String(value).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (!t) return null;
  if (/valve|vanne|robinet|clapet/.test(t)) return 'valve';
  if (/flange|bride/.test(t)) return 'flange';
  if (/stiff|raidisseur|renfort|longitudinal|profile|profil|bulb/.test(t)) return 'stiffener';
  if (/plate|tole|bulkhead|cloison|bordage|shell/.test(t)) return 'plate';
  if (/pipe|tube|tuyau|elbow|bend|coude|reduc|fitting|sleeve|penetration|nozzle|coupling|olet|\btee\b|\bcap\b|^te$/.test(t)) return 'pipe';
  return null;
}

// Attribute names accepted in the extras, with common French and CAD spellings.
const KEYS = {
  line: ['line', 'ligne', 'line_id', 'lineid', 'pipeline', 'line_no', 'lineno'],
  system: ['system', 'systeme', 'système', 'sys'],
  type: ['type', 'kind', 'category', 'categorie', 'catégorie'],
  deck: ['deck', 'pont', 'level', 'niveau'],
  compartment: ['compartment', 'compartiment', 'room', 'local', 'space'],
  adjacent: ['adjacent', 'other_side', 'autre_cote', 'autre_côté'],
  frame: ['frame', 'couple', 'fr'],
  seq: ['seq', 'sequence', 'séquence', 'order', 'ordre'],
  diameter: ['diameter', 'diametre', 'diamètre', 'dn', 'od', 'size'],
  thickness: ['thickness', 'epaisseur', 'épaisseur', 'thk'],
  mark: ['mark', 'repere', 'repère', 'tag', 'piece_mark', 'piecemark'],
  confined: ['confined', 'confine', 'confiné', 'espace_confine', 'espace_confiné'],
  penetration: ['penetration', 'pénétration', 'passage'],
  length: ['length', 'longueur'],
  through: ['through', 'traverse', 'traversee', 'traversée'],
};
const LOOKUP = new Map(Object.entries(KEYS).flatMap(([k, names]) => names.map((n) => [n, k])));

// A number from 12, "12,5", "DN65" or "Ø 65 mm".
const num = (v) => {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const m = /-?\d+(?:[.,]\d+)?/.exec(String(v));
  return m ? parseFloat(m[0].replace(',', '.')) : null;
};
const bool = (v) => v === true || v === 1 || /^(true|yes|oui|1|y|o)$/i.test(String(v == null ? '' : v).trim());
const str = (v) => (v == null || v === '' ? null : String(v).trim());

// "bw 101" / "BW101" / "bw_101" → "BW-101".
export function canonLine(s) {
  if (s == null) return null;
  const t = String(s).trim().toUpperCase().replace(/[\s_.]+/g, '-').replace(/^([A-Z]+)(\d)/, '$1-$2').replace(/-+/g, '-');
  return t || null;
}

// The attributes an object carries itself, with keys normalised.
export function readAttrs(userData) {
  const out = {};
  if (!userData || typeof userData !== 'object') return out;
  for (const [k, v] of Object.entries(userData)) {
    const key = LOOKUP.get(String(k).trim().toLowerCase());
    if (key && v != null && v !== '') out[key] = v;
  }
  return out;
}
const hasIdentity = (at) => at.type != null || at.seq != null || at.mark != null || at.line != null;

export function compilePattern(src, fallback) {
  try { return new RegExp(src || fallback, 'i'); } catch (e) { return new RegExp(fallback, 'i'); }
}
// Checks a user pattern: returns the error message, or null when it can be used.
export function patternError(src) {
  if (!src) return null;
  try { new RegExp(src, 'i'); return null; } catch (e) { return String(e.message || e); }
}

function readName(name, linePat, platePat) {
  if (!name) return null;
  const p = platePat.exec(name);
  if (p) {
    const mark = ((p.groups && p.groups.mark) || p[1] || p[0]).toUpperCase().replace(/_/g, '-');
    return { mark, type: STIFFENER_MARK.test(mark) ? 'stiffener' : 'plate' };
  }
  const m = linePat.exec(name);
  if (!m) return null;
  const g = m.groups || {};
  const line = canonLine(g.line || m[1] || m[0]);
  if (!line) return null;
  const part = (g.part || '').toUpperCase();
  return { line, seq: num(g.seq), type: PART_TYPE[part] || 'pipe', penetration: part === 'PEN' };
}

// Walks a model and returns its items (one per segment, valve, flange, plate or stiffener) and
// the indexes the search and the safety panel read. `root` is a three.js Object3D.
export function classifyModel(root, opts = {}) {
  const linePat = compilePattern(opts.linePattern, DEFAULT_LINE_PATTERN);
  const platePat = compilePattern(opts.platePattern, DEFAULT_PLATE_PATTERN);
  const own = new Map();
  const attrsOf = (o) => { let a = own.get(o); if (!a) { a = readAttrs(o.userData); own.set(o, a); } return a; };
  const nameInfo = new Map();
  const nameOf = (o) => { if (!nameInfo.has(o)) nameInfo.set(o, readName(o.name, linePat, platePat)); return nameInfo.get(o); };

  // The object that stands for a mesh: the nearest node with its own attributes or a readable name.
  function ownerOf(mesh) {
    let c = null;
    for (let n = mesh; n && n !== root.parent; n = n.parent) {
      if (hasIdentity(attrsOf(n)) || nameOf(n)) { c = n; break; }
    }
    if (!c) return null;
    // Meshes with several materials come as children named after their node: keep the node.
    while (c.parent && c.parent !== root.parent && !hasIdentity(attrsOf(c)) && nameOf(c.parent) && c.name.startsWith(c.parent.name)) c = c.parent;
    return c;
  }

  const items = [], byOwner = new Map(), structure = [];
  const compartments = new Map();
  const noteCompartment = (name, deck, confined) => {
    if (!name) return;
    const key = String(name).trim().toLowerCase();
    let c = compartments.get(key);
    if (!c) { c = { name: String(name).trim(), decks: new Set(), confined: false }; compartments.set(key, c); }
    if (deck) c.decks.add(String(deck));
    if (confined) c.confined = true;
  };

  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const at = attrsOf(o);
    // A node that only describes a compartment (e.g. a tank volume marked confined).
    if (at.compartment && !hasIdentity(at)) noteCompartment(at.compartment, at.deck, at.confined != null && bool(at.confined));
    if (!o.isMesh) return;
    const owner = ownerOf(o);
    if (!owner) { structure.push(o); return; }
    let it = byOwner.get(owner);
    if (!it) { it = makeItem(owner); if (!it) { structure.push(o); return; } byOwner.set(owner, it); items.push(it); }
    it.meshes.push(o);
  });

  function makeItem(owner) {
    // Inherited attributes: from the root down to the owner, the nearest wins.
    const chain = [];
    for (let n = owner; n && n !== root.parent; n = n.parent) chain.unshift(n);
    const eff = {};
    chain.forEach((n) => Object.assign(eff, attrsOf(n)));
    const mine = attrsOf(owner), fromName = nameOf(owner);
    const bare = !hasIdentity(mine) && Object.keys(mine).length === 0;

    // An explicit type the module does not handle (support, hanger…) leaves the object as structure.
    if (eff.type != null && !typeFrom(eff.type)) return null;
    let type = typeFrom(eff.type);
    let line = canonLine(eff.line);
    let mark = str(eff.mark);
    let seq = num(mine.seq);
    if (fromName) {
      if (!line && fromName.line) line = fromName.line;
      if (!mark && fromName.mark) mark = fromName.mark;
      if (!type) type = fromName.type;
      // The sequence is read from the name only when the object has no attributes of its own.
      if (seq == null && bare && fromName.seq != null) seq = fromName.seq;
    }
    if (!type) type = line ? 'pipe' : mark ? 'plate' : null;
    if (!type) return null;
    if (LINE_TYPES.has(type) && !line) return null;
    if (PLATE_TYPES.has(type)) {
      if (!mark) mark = owner.name;
      if (!mark) return null;
      mark = String(mark).toUpperCase();
    }

    const prefix = line ? line.split('-')[0] : null;
    const it = {
      id: owner.uuid, name: owner.name || mark || line, object: owner, meshes: [],
      type, line: LINE_TYPES.has(type) ? line : null, mark: PLATE_TYPES.has(type) ? mark : null,
      system: systemCode(eff.system) || (LINE_TYPES.has(type) ? prefix : null),
      deck: str(eff.deck), compartment: str(eff.compartment), adjacent: str(eff.adjacent), frame: str(eff.frame), seq,
      diameter: num(eff.diameter), thickness: num(eff.thickness), length: num(mine.length),
      confined: eff.confined != null ? bool(eff.confined) : null,
      penetration: (mine.penetration != null && bool(mine.penetration)) || (fromName ? !!fromName.penetration : false),
      through: str(mine.through),
    };
    noteCompartment(it.compartment, it.deck, it.confined === true);
    noteCompartment(it.adjacent, null, false);
    return it;
  }

  // Indexes: lines, plates and stiffeners, systems.
  const lines = new Map(), plates = [], systems = new Map();
  items.forEach((it) => {
    if (it.line) {
      let l = lines.get(it.line);
      if (!l) { l = { id: it.line, system: it.system, items: [] }; lines.set(it.line, l); }
      if (!l.system && it.system) l.system = it.system;
      l.items.push(it);
    } else if (it.mark) plates.push(it);
  });
  lines.forEach((l) => {
    let s = systems.get(l.system || '');
    if (!s) { s = { code: l.system || '', lines: [] }; systems.set(s.code, s); }
    s.lines.push(l.id);
  });
  const byId = new Map(items.map((it) => [it.id, it]));
  const byMesh = new Map();
  items.forEach((it) => it.meshes.forEach((m) => byMesh.set(m, it)));
  return { items, byId, byMesh, lines, plates, systems, compartments, structure };
}
