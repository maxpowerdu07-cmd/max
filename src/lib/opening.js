// The opening (components/Opening.jsx) plays once per session, never under prefers-reduced-motion, and not
// when a new version of the page takes over from the one that was open.
import { prefersReducedMotion } from './platform.js';
import { resumed } from './hot.js';

const KEY = 'dd_docked';
let taken = false;

// True once per session, for the first one who asks. Where the browser keeps no session storage, once per page.
export function takeOpening() {
  if (taken || resumed() || prefersReducedMotion()) return false;
  taken = true;
  try {
    if (sessionStorage.getItem(KEY)) return false;
    sessionStorage.setItem(KEY, '1');
  } catch (e) { /* no storage */ }
  return true;
}
