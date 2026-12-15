// Drawing kit shared by the ship drawings (profile, deck plans): ISO 3098 lettering metrics, the hazard
// hatching as SVG patterns, the sign marks, the title block, and the size of a drawing's box. Drawings
// are laid out in screen pixels so lettering keeps a fixed size: a label that does not fit is left out
// rather than shrunk below 9 px (docs/design.md, "Drawings").
import React, { useCallback, useLayoutEffect, useState } from 'react';
import { HAZARD_KEYS } from '../../lib/model.js';

// Advance widths of osifont in em (measured from the font): capitals .56, small letters .46, figures .48.
const ADV = (c) => (c === ' ' ? 0.44 : /[0-9]/.test(c) ? 0.48 : /[A-ZÀ-ÞА-Я]/.test(c) ? 0.6 : /[a-zà-ÿа-я]/.test(c) ? 0.48 : 0.52);
export const TRACK = 0.02; // letter spacing in em, as .draw-type
export function textW(s, size) { let w = 0; for (const c of String(s)) w += ADV(c) + TRACK; return w * size; }

// Capitals for a GA room name, keeping units in small letters (630 m², 5,4 × 6,0 m; not 2M, a two-man cabin).
export function caps(s, lang) {
  return String(s).toLocaleUpperCase(lang === 'bg' ? 'bg' : lang === 'en' ? 'en' : 'fr').replace(/(\d)\s?M²/g, '$1 m²').replace(/(\d) M\b/g, '$1 m');
}

// The largest lettering that fits a w × h box (px): one line, two lines, then along a narrow room.
// names: the full name first, then shorter ones. Returns { lines, size, v } or null.
export function fitText(names, w, h, sizes = [11, 10, 9], pad = 3) {
  const one = (t, s, bw, bh) => textW(t, s) <= bw - 2 * pad && s * 1.05 <= bh - pad;
  const two = (t, s, bw, bh) => {
    const sp = [...t.matchAll(/ /g)].map((x) => x.index); if (!sp.length || s * 2.3 > bh - pad) return null;
    let best = null;
    sp.forEach((i) => { const a = t.slice(0, i), b = t.slice(i + 1), m = Math.max(textW(a, s), textW(b, s)); if (!best || m < best.m) best = { m, lines: [a, b] }; });
    return best && best.m <= bw - 2 * pad ? best.lines : null;
  };
  for (const t of names.filter(Boolean)) {
    for (const s of sizes) {
      if (one(t, s, w, h)) return { lines: [t], size: s, v: false };
      const l2 = two(t, s, w, h); if (l2) return { lines: l2, size: s, v: false };
    }
    // A long, narrow room: the name runs along it, as on the drawing.
    if (h > w * 1.6) for (const s of sizes) if (one(t, s, h, w)) return { lines: [t], size: s, v: true };
  }
  return null;
}

// Size of an element, kept up to date: [ref callback, { w, h }].
export function useBox() {
  const [el, setEl] = useState(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    if (!el) return undefined;
    const set = () => { const r = el.getBoundingClientRect(); setBox((b) => (Math.abs(b.w - r.width) < 0.5 && Math.abs(b.h - r.height) < 0.5 ? b : { w: r.width, h: r.height })); };
    set();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(set); ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [useCallback((n) => setEl(n), []), box];
}

// Hazard hatching, the same recipe as the legend swatches (.hz-sw in styles.css): hot work a single 45°
// hatch, confined space cross-hatched, height in yellow and black barrier stripes, blasting stippled like
// grit. Colours come from the stylesheet (plan.css, .hp-*), so both palettes work.
export function HatchDefs({ id }) {
  return (
    <defs>
      <pattern id={id + '-hot'} className="hp hp-hot" patternUnits="userSpaceOnUse" width="4" height="4" patternTransform="rotate(45)"><rect className="hp-i" width="1.6" height="4" /></pattern>
      <pattern id={id + '-confined'} className="hp hp-confined" patternUnits="userSpaceOnUse" width="4" height="4" patternTransform="rotate(45)"><rect className="hp-i" width="1.2" height="4" /><rect className="hp-i" width="4" height="1.2" /></pattern>
      <pattern id={id + '-height'} className="hp hp-height" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)"><rect className="hp-k" width="6" height="6" /><rect className="hp-i" width="3" height="6" /></pattern>
      <pattern id={id + '-blast'} className="hp hp-blast" patternUnits="userSpaceOnUse" width="4" height="4"><circle className="hp-i" cx="2" cy="2" r="1.15" /></pattern>
    </defs>);
}
export const hatchUrl = (id, type) => 'url(#' + id + '-' + (HAZARD_KEYS.includes(type) ? type : 'hot') + ')';

// A sign mark drawn in a drawing: the shapes of Mark in ui.jsx (red circle with a bar: stop; yellow
// triangle with a black edge: warning), s pixels wide, centred on x, y.
export function SignMark({ kind, x, y, s = 12 }) {
  const t = 'translate(' + (x - s / 2).toFixed(1) + ' ' + (y - s / 2).toFixed(1) + ') scale(' + (s / 12).toFixed(3) + ')';
  if (kind === 'stop') return <g className="mk-stop sign" transform={t}><circle className="sign-ring" cx="6" cy="6" r="6.6" /><circle className="f" cx="6" cy="6" r="5.6" /><rect className="c" x="2.5" y="4.95" width="7" height="2.1" /></g>;
  return <g className="mk-warn sign" transform={t}><path className="sign-ring" d="M6 -.4 12.4 11.5H-.4Z" /><path className="f" d="M6 .9 11.3 10.8H.7Z" /><path className="c" d="M6 4.4v3.1M6 9.2v.05" /></g>;
}

// Title block (cartouche): ruled cells in ISO lettering with the facts the app knows, drawn with its
// top-left corner at x, y. rows: [[cell, ...]];
// a cell is { t, big }; each cell takes the width of its text, and the spare width is shared out.
export function TitleBlock({ x, y, w, rows }) {
  const h = rows.length * TB_ROW;
  return (
    <g className="tb" transform={'translate(' + x + ' ' + y + ')'}>
      <rect className="tb-box" width={w} height={h} />
      {rows.map((cells, r) => {
        const nat = cells.map((c) => textW(c.t, c.big ? TB_BIG : TB_SIZE) + 12), tot = nat.reduce((s, v) => s + v, 0);
        let cx = 0;
        return (
          <g key={r}>
            {r > 0 && <path className="tb-rule" d={'M0 ' + r * TB_ROW + 'H' + w} />}
            {cells.map((c, i) => {
              const cw = (w * nat[i]) / tot, x0 = cx; cx += cw;
              return (
                <g key={i}>
                  {i > 0 && <path className="tb-rule" d={'M' + x0.toFixed(1) + ' ' + r * TB_ROW + 'v' + TB_ROW} />}
                  <text className={'tb-t' + (c.big ? ' big' : '')} x={x0 + 5} y={r * TB_ROW + TB_ROW / 2 + 0.5} dominantBaseline="central">{c.t}</text>
                </g>);
            })}
          </g>);
      })}
      <path className="tb-top" d={'M0 0H' + w} />
    </g>);
}
export const TB_ROW = 19, TB_SIZE = 10.5, TB_BIG = 12.5;
// The narrowest title block that holds its rows.
export const tbWidth = (rows) => Math.ceil(Math.max(...rows.map((cells) => cells.reduce((s, c) => s + textW(c.t, c.big ? TB_BIG : TB_SIZE) + 12, 0))));
