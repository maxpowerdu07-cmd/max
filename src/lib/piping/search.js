// Search over lines, systems and plates. Matching ignores case, accents, spaces, dashes,
// underscores, dots and slashes, so "bw101", "BW 101" and "bw-101" all find BW-101.

export function normKey(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s\-_./·]+/g, '');
}

const collator = typeof Intl !== 'undefined' ? new Intl.Collator('en', { numeric: true, sensitivity: 'base' }) : null;
const cmp = (a, b) => (collator ? collator.compare(a, b) : a < b ? -1 : a > b ? 1 : 0);
const KIND_ORDER = { line: 0, plate: 1, system: 2 };

// Entries the search runs over. `systemNames(code)` gives the names a system can be searched by.
export function buildSearchIndex(model, systemNames) {
  const out = [];
  model.lines.forEach((l) => out.push({ kind: 'line', id: l.id, label: l.id, system: l.system, count: l.items.length, keys: [normKey(l.id)] }));
  model.plates.forEach((p) => out.push({ kind: 'plate', id: p.id, label: p.mark, type: p.type, compartment: p.compartment, keys: [normKey(p.mark)] }));
  model.systems.forEach((s) => {
    if (!s.code) return;
    const names = systemNames ? systemNames(s.code) : [];
    out.push({ kind: 'system', id: s.code, label: s.code, count: s.lines.length, keys: [s.code, ...names].map(normKey).filter(Boolean) });
  });
  return out;
}

// Best matches for a query: exact, then starting with, then containing; lines before plates
// before systems when equal; natural order of names after that.
export function suggest(index, query, limit = 8) {
  const q = normKey(query);
  if (!q) return [];
  const hits = [];
  for (const e of index) {
    let best = null;
    for (const k of e.keys) {
      const at = k.indexOf(q);
      if (at < 0) continue;
      const score = k === q ? 0 : at === 0 ? 1 : 2;
      if (!best || score < best.score || (score === best.score && at < best.at)) best = { score, at };
    }
    if (best) hits.push({ e, ...best });
  }
  hits.sort((x, y) => x.score - y.score || x.at - y.at || KIND_ORDER[x.e.kind] - KIND_ORDER[y.e.kind] || cmp(x.e.label, y.e.label));
  return hits.slice(0, limit).map((h) => h.e);
}
