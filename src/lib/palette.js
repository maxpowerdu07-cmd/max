import { useEffect, useState } from 'react';

// Two palettes, as on a ship's bridge: night (slate, the default) and day (white paper). The choice is kept
// per device. The palette is an attribute on <html>, so the stylesheet does the work; code that draws with
// colours itself (three.js, canvas) reads them with cssVar() and redraws on 'palettechange'.
const KEY = 'dd_palette';
export const PALETTES = ['night', 'day'];

export function readPalette() {
  try { const v = localStorage.getItem(KEY); if (PALETTES.includes(v)) return v; } catch (e) { /* storage blocked */ }
  return 'night';
}

export function currentPalette() {
  const v = typeof document !== 'undefined' ? document.documentElement.dataset.palette : null;
  return PALETTES.includes(v) ? v : 'night';
}

export function applyPalette(p, remember = true) {
  const v = PALETTES.includes(p) ? p : 'night';
  document.documentElement.dataset.palette = v;
  if (remember) { try { localStorage.setItem(KEY, v); } catch (e) { /* storage blocked */ } }
  // The browser's own bars (theme-color) take the colour of the top bar, so the window reads as one piece.
  const meta = document.querySelector('meta[name="theme-color"]');
  const bar = cssVar('--bar');
  if (meta && bar) meta.setAttribute('content', bar);
  window.dispatchEvent(new CustomEvent('palettechange', { detail: v }));
}

// A colour token of the current palette, e.g. cssVar('--hz-hot'). Falls back when the page has no styles.
export function cssVar(name, fallback = '') {
  if (typeof document === 'undefined') return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

// The current palette; re-renders the component when it changes.
export function usePalette() {
  const [p, setP] = useState(currentPalette);
  useEffect(() => {
    const on = (e) => setP(e.detail);
    window.addEventListener('palettechange', on);
    return () => window.removeEventListener('palettechange', on);
  }, []);
  return p;
}
