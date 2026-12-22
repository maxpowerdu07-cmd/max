// Lettering metrics and box measuring shared by the ship drawings. Drawings are laid out in screen pixels
// so their ISO 3098 lettering keeps a fixed size: a name that does not fit its room is shortened, turned
// along it, or left out, never shrunk below 9 px (docs/design.md, "Drawings").
import { useCallback, useLayoutEffect, useState } from 'react';

// Advance widths of osifont in em (measured from the font): capitals .56, small letters .46, figures .48.
const ADV = (c) => (c === ' ' ? 0.44 : /[0-9]/.test(c) ? 0.48 : /[A-ZÀ-ÞА-Я]/.test(c) ? 0.6 : /[a-zà-ÿа-я]/.test(c) ? 0.48 : 0.52);
const TRACK = 0.02;
export function textW(s, size) { let w = 0; for (const c of String(s)) w += ADV(c) + TRACK; return w * size; }

// Capitals for a room name, keeping units in small letters (630 m², 5,4 × 6,0 m; not 2M, a two-man cabin).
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
    const set = () => { const w = el.clientWidth, h = el.clientHeight; setBox((b) => (Math.abs(b.w - w) < 0.5 && Math.abs(b.h - h) < 0.5 ? b : { w, h })); };
    set();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(set); ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [useCallback((n) => setEl(n), []), box];
}
