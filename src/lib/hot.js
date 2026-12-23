// A new version of the claude.ai artifact reloads the page for whoever has it open. `window.claude.hot`
// hands what the old page leaves to the new one: the place on screen, and what was typed and not saved.
// Elsewhere (site server, installed app, plain file) there is no such thing and the page starts as usual.
// Never kept: passwords, codes, and the models people import, which stay in their page.
import { useEffect, useRef, useState } from 'react';

const parts = new Map(); // name -> { current: plain JSON }
let left = {}, back = false;

// Starts the page, with what the previous one left if there was one.
export function resume(start, hot = typeof window !== 'undefined' && window.claude ? window.claude.hot : null) {
  let done = false;
  const go = (data) => {
    if (done) return;
    done = true;
    left = data && typeof data === 'object' ? { ...data } : {};
    back = Object.keys(left).length > 0;
    start();
  };
  if (hot && typeof hot.snapshot === 'function') hot.snapshot(() => Object.fromEntries([...parts].map(([k, v]) => [k, v.current])));
  if (hot && typeof hot.ready === 'function') {
    hot.ready(go);
    // A viewer that never answers must not leave the page blank.
    setTimeout(() => go(hot.data), 1500);
  } else go(hot ? hot.data : null);
}

// True when this page takes over from an older version of itself.
export const resumed = () => back;

// What the old page left under this name, given once.
export function take(name) {
  const v = left[name];
  delete left[name];
  return v;
}

// useState whose value survives the reload. `keep` turns the value into what may be left behind.
export function useKept(name, initial, keep) {
  const [value, set] = useState(() => { const v = take(name); return v !== undefined ? v : typeof initial === 'function' ? initial() : initial; });
  const now = useRef(null); now.current = keep ? keep(value) : value;
  useEffect(() => { parts.set(name, now); return () => { if (parts.get(name) === now) parts.delete(name); }; }, [name]);
  return [value, set];
}
