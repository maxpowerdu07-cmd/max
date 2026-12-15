// The opening: the overview drawing is plotted once per session, the way a pen plotter draws it (hull
// line, then decks, then the zones), in 1.2 s or less, and never under prefers-reduced-motion
// (docs/design.md, "Motion"). The drawing is usable from the first frame: plotting is only a style.
import { prefersReducedMotion } from './platform.js';

const KEY = 'dd_plotted';
export const PLOT_MS = 1150;
let taken = false;

// True once per session, for the first drawing that asks. A blocked storage means no plot at all,
// rather than one on every visit.
export function takePlot() {
  if (taken || prefersReducedMotion()) return false;
  try {
    if (sessionStorage.getItem(KEY)) return false;
    sessionStorage.setItem(KEY, '1');
  } catch (e) { return false; }
  taken = true;
  return true;
}
