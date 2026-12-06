import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlertTriangle, Siren } from 'lucide-react';
import { ISSUES } from '../lib/model.js';
import { pick } from '../lib/i18n.js';
import { alertLabel, alertSubject } from '../views/text.js';

// The tabs roll at this speed, in pixels per second: slow enough to read a tab as it passes.
const SPEED = 45;
// After a finger leaves the strip, it waits this long before rolling again.
const RESUME_MS = 3000;
// A press that moves further than this drags the strip instead of opening a tab.
const DRAG_PX = 6;

// Paused while anything holds the strip.
function settle(a, held) {
  if (!a) return;
  if (held.size) { if (a.playState === 'running') a.pause(); }
  else if (a.playState === 'paused') a.play();
}

// When the tabs do not fit, they roll by themselves like a ticker, so every alert passes in view:
// one run of tabs, then a copy of it right behind, and the pair slides left by one run, over and over.
// The strip stops while the mouse is on it, while a finger holds or drags it (a drag moves it by
// hand) and while a tab has the keyboard focus. The wheel and the trackpad move it too. With
// "reduce motion" on, the tabs stay still and scroll by hand, as they do when they fit.
function useRolling(viewRef, trackRef, runRef, active) {
  const [rolling, setRolling] = useState(false);
  const anim = useRef(null);
  const period = useRef(0);
  const holds = useRef(new Set());

  // Rolls only when the tabs overflow and motion is welcome.
  useLayoutEffect(() => {
    const view = viewRef.current, run = runRef.current;
    if (!active || !view || !run || typeof ResizeObserver === 'undefined') { setRolling(false); return undefined; }
    const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const check = () => setRolling(!(mq && mq.matches) && run.offsetWidth > view.clientWidth + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(view);
    ro.observe(run);
    if (mq) mq.addEventListener('change', check);
    return () => { ro.disconnect(); if (mq) mq.removeEventListener('change', check); };
  }, [viewRef, runRef, active]);

  // The animation itself, built again when the tabs change width, from where the strip stands.
  useLayoutEffect(() => {
    const track = trackRef.current, run = runRef.current;
    const copy = run && run.nextElementSibling;
    if (!rolling || !track || !copy || typeof track.animate !== 'function') return undefined;
    const build = () => {
      const p = copy.offsetLeft - run.offsetLeft;
      if (p <= 0 || p === period.current) return;
      const prev = anim.current;
      const at = prev && period.current ? (((prev.currentTime || 0) / 1000) * SPEED) % period.current : 0;
      const next = track.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(' + -p + 'px)' }], { duration: (p / SPEED) * 1000, iterations: Infinity, easing: 'linear' });
      next.currentTime = ((at % p) / SPEED) * 1000;
      if (prev) prev.cancel();
      anim.current = next;
      period.current = p;
      settle(next, holds.current);
    };
    build();
    const ro = new ResizeObserver(build);
    ro.observe(run);
    return () => {
      ro.disconnect();
      if (anim.current) anim.current.cancel();
      anim.current = null;
      period.current = 0;
    };
  }, [rolling, trackRef, runRef]);

  // What stops, moves and starts the strip again.
  useEffect(() => {
    const view = viewRef.current;
    if (!rolling || !view) return undefined;
    const held = holds.current;
    let timer = 0, press = null, swallow = false;
    // Moves the strip by dx pixels (to the right when positive), wrapping around.
    const shift = (dx) => {
      const a = anim.current, p = period.current;
      if (!a || !p) return;
      const d = (p / SPEED) * 1000;
      let t = ((a.currentTime || 0) - (dx / SPEED) * 1000) % d;
      if (t < 0) t += d;
      a.currentTime = t;
    };
    const hold = (why) => { held.add(why); settle(anim.current, held); };
    const free = (why) => { held.delete(why); settle(anim.current, held); };
    const enter = (e) => { if (e.pointerType === 'mouse') hold('hover'); };
    const leave = (e) => { if (e.pointerType === 'mouse') { held.delete('press'); free('hover'); } };
    const down = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      clearTimeout(timer);
      swallow = false;
      press = { id: e.pointerId, x: e.clientX, moved: false };
      hold('press');
    };
    const move = (e) => {
      if (!press || e.pointerId !== press.id) return;
      const dx = e.clientX - press.x;
      if (!press.moved) {
        if (Math.abs(dx) < DRAG_PX) return;
        press.moved = true;
        try { view.setPointerCapture(e.pointerId); } catch (x) { /* the pointer is already gone */ }
      }
      press.x = e.clientX;
      shift(dx);
    };
    const up = (e) => {
      if (!press || e.pointerId !== press.id) return;
      swallow = press.moved && e.type === 'pointerup';
      press = null;
      if (e.pointerType === 'mouse') { free('press'); return; }
      timer = setTimeout(() => free('press'), RESUME_MS);
    };
    // A drag is not a tap: the tab under the finger stays closed.
    const click = (e) => { if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); } };
    const wheel = (e) => {
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
      if (!d) return;
      e.preventDefault();
      shift(-d * (e.deltaMode === 1 ? 16 : 1));
    };
    // A tab reached with the keyboard comes to the start of the strip, which waits there.
    const focusIn = (e) => {
      const tab = e.target.closest ? e.target.closest('.alarm-tab') : null;
      if (!tab || !tab.matches(':focus-visible')) return;
      const a = anim.current, p = period.current;
      if (a && p) a.currentTime = ((tab.offsetLeft % p) / SPEED) * 1000;
      hold('focus');
    };
    const focusOut = (e) => { if (!view.contains(e.relatedTarget)) free('focus'); };
    // The strip moves only through the animation: a focus that scrolls it is undone.
    const scrolled = () => { if (view.scrollLeft) view.scrollLeft = 0; };
    const on = [
      ['pointerenter', enter], ['pointerleave', leave], ['pointerdown', down], ['pointermove', move],
      ['pointerup', up], ['pointercancel', up], ['click', click, true], ['wheel', wheel, { passive: false }],
      ['focusin', focusIn], ['focusout', focusOut], ['scroll', scrolled],
    ];
    for (const [type, fn, opt] of on) view.addEventListener(type, fn, opt);
    return () => {
      for (const [type, fn, opt] of on) view.removeEventListener(type, fn, opt);
      clearTimeout(timer);
      held.clear();
    };
  }, [rolling, viewRef]);

  return rolling;
}

// The alert strip of the top bar, read like a ship's alarm panel: the count, then one tab per open
// alert, worst first. Red tabs stop the work (severity 2 and up), dark tabs with an amber edge are
// to sort out, and a person in a confined space without a valid test flashes. A tab opens its zone;
// the count opens the full list on the summary.
export default function AlarmBar({ alerts, lang, tx, onOpen, onAll }) {
  const viewRef = useRef(null), trackRef = useRef(null), runRef = useRef(null);
  const rolling = useRolling(viewRef, trackRef, runRef, alerts.length > 0);
  if (!alerts.length) {
    return <div className="alarms calm"><span className="alarms-ok"><span className="live-dot" aria-hidden="true" />{tx('Aucune alerte', 'No alerts')}</span></div>;
  }
  const n = alerts.length, stops = alerts.some((al) => al.sev >= 2);
  const word = tx(n > 1 ? 'alertes' : 'alerte', n > 1 ? 'alerts' : 'alert');
  // The copy that follows the run is for the eyes only: out of the focus order and of screen readers.
  const tab = (al, copy) => {
    const Ico = al.sev >= 3 ? Siren : AlertTriangle;
    return (
      <button key={al.id} type="button" className={'alarm-tab' + (al.sev >= 2 ? '' : ' minor') + (al.sev >= 3 ? ' flash' : '')}
        title={alertLabel(al, lang) + ', ' + alertSubject(al, lang)} onClick={() => onOpen(al.zone.id)} tabIndex={copy ? -1 : undefined}>
        <Ico size={15} strokeWidth={2.4} aria-hidden="true" />
        <span className="what">{pick(lang, ISSUES[al.code].sfr, ISSUES[al.code].sen)}</span>
        <span className="where">{alertSubject(al, lang)}</span>
      </button>);
  };
  return (
    <div className="alarms" role="region" aria-label={tx('Alertes', 'Alerts')}>
      <button type="button" className={'alarm-count' + (stops ? '' : ' warn')} onClick={onAll} aria-label={n + ' ' + word + ', ' + tx('voir la liste', 'see the list')}>
        <AlertTriangle size={16} strokeWidth={2.4} aria-hidden="true" /><b>{n}</b><span>{word}</span>
      </button>
      <div className={'alarm-tabs' + (rolling ? ' rolling' : '')} ref={viewRef}>
        <div className="alarm-track" ref={trackRef}>
          <div className="alarm-run" ref={runRef}>{alerts.map((al) => tab(al, false))}</div>
          {rolling && <div className="alarm-run" aria-hidden="true">{alerts.map((al) => tab(al, true))}</div>}
        </div>
      </div>
    </div>);
}
