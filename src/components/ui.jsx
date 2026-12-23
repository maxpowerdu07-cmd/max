// Shared interface pieces: sheets, menus, plates, signs, panes and controls.
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus, X } from 'lucide-react';
import { HAZARDS, ISSUES, STATUS } from '../lib/model.js';
import { pick } from '../lib/i18n.js';
import { plateOf, plateTone } from '../lib/plate.js';
import { prefersReducedMotion } from '../lib/platform.js';

const COMPACT = '(max-width: 899px)';
export function useIsCompact() {
  const [compact, setCompact] = useState(() => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(COMPACT).matches);
  useEffect(() => {
    const m = window.matchMedia(COMPACT), f = () => setCompact(m.matches);
    f(); m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return compact;
}

// Escape closes the layer on top, and only that one.
const layers = [];
function onLayerKey(e) { if (e.key === 'Escape' && layers.length) { e.preventDefault(); layers[layers.length - 1](); } }
function pushLayer(fn) {
  if (!layers.length) window.addEventListener('keydown', onLayerKey);
  layers.push(fn);
  return () => { const i = layers.lastIndexOf(fn); if (i >= 0) layers.splice(i, 1); if (!layers.length) window.removeEventListener('keydown', onLayerKey); };
}

function useLayer(onClose, exitMs) {
  const [closing, setClosing] = useState(false);
  const state = useRef({ closing: false, onClose });
  state.current.onClose = onClose;
  const close = useCallback(() => {
    if (state.current.closing) return;
    state.current.closing = true; setClosing(true);
    setTimeout(() => state.current.onClose(), prefersReducedMotion() ? 110 : exitMs);
  }, [exitMs]);
  useEffect(() => pushLayer(close), [close]);
  return [closing, close, state];
}

// What each open menu gives the focus back to. A sheet opened from a menu outlives it: when the sheet closes,
// the focus goes to the button of the menu, not to the item that is gone.
const openers = new WeakMap();
function useFocusReturn(ref, grab, opener) {
  useEffect(() => {
    const el = ref.current, on = document.activeElement, before = on && on !== document.body ? on : opener;
    const menu = before && before.closest && before.closest('[role="menu"]'), back = [before, menu && openers.get(menu)];
    if (el) openers.set(el, before);
    if (el && grab) { const auto = el.querySelector('[data-autofocus]'); (auto || el).focus({ preventScroll: true }); }
    return () => {
      // Give focus back only if it is still ours: a sheet opened from a menu keeps its focus.
      const now = document.activeElement;
      const ours = !now || now === document.body || (el && el.contains(now));
      const to = back.find((n) => n && n.focus && document.contains(n));
      if (ours && to) { try { to.focus({ preventScroll: true }); } catch (e) {} }
    };
  }, []);
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function trapTab(e, el) {
  if (e.key !== 'Tab' || !el) return;
  const items = [...el.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null);
  if (!items.length) { e.preventDefault(); return; }
  const first = items[0], last = items[items.length - 1];
  if (e.shiftKey && (document.activeElement === first || document.activeElement === el)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

// A sheet is a sheet of paper: a ruled head cell (title, optional subtitle, close button), a body, and a
// footer with the actions. A centred dialog on wide screens, a bottom sheet with a grabber on a phone.
// `nonmodal` keeps the page usable behind it (phone only); `detent` rests at half height first,
// or at `detentHeight` (a CSS length) when given. `className` names one kind of sheet for sheets.css.
export function Sheet({ title, sub, icon, children, footer, onClose, width, nonmodal = false, detent = false, detentHeight, label, closeLabel = 'Fermer', className }) {
  const compact = useIsCompact();
  // Unmount just after the exit animation of sheets.css (160 ms on a phone, 120 ms for a dialog).
  const [closing, close, st] = useLayer(onClose, compact ? 170 : 130);
  const [large, setLarge] = useState(false);
  const ref = useRef(null), drag = useRef(null);
  useFocusReturn(ref, !(nonmodal && compact));

  const onDown = (e) => {
    if (!compact || e.target.closest('button, input, select, a, textarea')) return;
    drag.current = { y0: e.clientY, t0: Date.now(), dy: 0 };
    ref.current.style.transition = 'none';
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {}
  };
  const onMove = (e) => {
    const d = drag.current; if (!d) return;
    d.dy = e.clientY - d.y0;
    ref.current.style.transform = 'translateY(' + (d.dy > 0 ? d.dy : d.dy * 0.2) + 'px)';
  };
  const onUp = () => {
    const d = drag.current, el = ref.current; if (!d || !el) return;
    drag.current = null;
    const v = d.dy / Math.max(1, Date.now() - d.t0);
    // The release carries the finger's motion on, so it decelerates: --ease-out, as fast as a close.
    el.style.transition = 'transform 180ms var(--ease-out)';
    const down = d.dy > 110 || (d.dy > 24 && v > 0.11), up = d.dy < -36;
    if (Math.abs(d.dy) < 4 && detent) { el.style.transform = ''; setLarge((x) => !x); }
    else if (up && detent && !large) { el.style.transform = ''; setLarge(true); }
    else if (down && detent && large) { el.style.transform = ''; setLarge(false); }
    else if (down) { st.current.closing = true; el.style.transform = 'translateY(100%)'; setTimeout(() => st.current.onClose(), 180); return; }
    else el.style.transform = '';
    setTimeout(() => { if (ref.current) ref.current.style.transition = ''; }, 200);
  };
  const dragProps = { onPointerDown: onDown, onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp };

  return createPortal(
    <div className={'sheet-layer' + (closing ? ' closing' : '') + (nonmodal ? ' nonmodal' : '')}>
      {!(nonmodal && compact) && <div className="sheet-scrim" onClick={close} />}
      <div ref={ref} className={'sheet' + (detent ? ' detent' : '') + (large ? ' large' : '') + (className ? ' ' + className : '')} role="dialog" aria-modal={!(nonmodal && compact)} aria-label={label || (typeof title === 'string' ? title : undefined)}
        tabIndex={-1} style={width || detentHeight ? { ...(width ? { '--sheet-w': width + 'px' } : null), ...(detentHeight ? { '--detent-h': detentHeight } : null) } : undefined} onKeyDown={(e) => { if (!(nonmodal && compact)) trapTab(e, ref.current); }}>
        <div className="sheet-grab" {...dragProps} aria-hidden="true" />
        {(title || icon) && (
          <div className="sheet-head" {...dragProps}>
            {icon && <span className="sheet-key">{icon}</span>}
            <h2 className="sheet-title">{title}{sub && <small>{sub}</small>}</h2>
            <button type="button" className="icon-btn sm" onClick={close} aria-label={closeLabel}><X size={16} strokeWidth={2.4} aria-hidden="true" /></button>
          </div>
        )}
        <div className="sheet-body">{typeof children === 'function' ? children(close) : children}</div>
        {footer && <div className="sheet-foot">{typeof footer === 'function' ? footer(close) : footer}</div>}
      </div>
    </div>, document.body);
}

// Confirmation for something that cannot be undone: the question, what it does, then Cancel on the left
// and the action, in red, on the right. The action keeps the focus, as before.
export function ConfirmSheet({ message, detail, confirmLabel, cancelLabel, onConfirm, onClose }) {
  const compact = useIsCompact();
  const [closing, close, st] = useLayer(onClose, compact ? 170 : 130);
  const ref = useRef(null), detailId = React.useId();
  useFocusReturn(ref, true);
  return createPortal(
    <div className={'sheet-layer confirm-layer' + (closing ? ' closing' : '')}>
      <div className="sheet-scrim" onClick={close} />
      <div ref={ref} className="sheet confirm" role="alertdialog" aria-modal="true" aria-label={message} aria-describedby={detail ? detailId : undefined} tabIndex={-1} onKeyDown={(e) => trapTab(e, ref.current)}>
        <div className="sheet-body">
          <p className="confirm-msg">{message}</p>
          {detail && <p className="confirm-detail" id={detailId}>{detail}</p>}
        </div>
        <div className="sheet-foot">
          <button type="button" className="btn" onClick={close}>{cancelLabel}</button>
          <button type="button" className="btn danger" data-autofocus onClick={() => { st.current.closing = true; st.current.onClose(); onConfirm(); }}>{confirmLabel}</button>
        </div>
      </div>
    </div>, document.body);
}

const MenuCtx = createContext(() => {});

// A menu anchored to its trigger on wide screens, a bottom sheet on a phone.
export function Menu({ anchor, onClose, children, align = 'end', label }) {
  const compact = useIsCompact();
  const [closing, close] = useLayer(onClose, compact ? 210 : 110);
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  useFocusReturn(ref, true, anchor);
  useLayoutEffect(() => {
    const el = ref.current; if (!el || !anchor || !anchor.getBoundingClientRect) return;
    const r = anchor.getBoundingClientRect(), h = el.offsetHeight, w = el.offsetWidth, vw = window.innerWidth, vh = window.innerHeight;
    const below = r.bottom + 8 + h <= vh - 12 || r.top - 8 - h < 12;
    const top = below ? Math.min(r.bottom + 8, Math.max(12, vh - 12 - h)) : r.top - 8 - h;
    const p = { top, '--origin': (below ? 'top ' : 'bottom ') + (align === 'end' ? 'right' : 'left') };
    if (align === 'end') p.right = Math.max(12, Math.min(vw - r.right, vw - 12 - w));
    else p.left = Math.max(12, Math.min(r.left, vw - 12 - w));
    setPos(p);
  }, [anchor, align]);
  const onKey = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') { trapTab(e, ref.current); return; }
    e.preventDefault();
    const items = [...ref.current.querySelectorAll('button.menu-item, .seg button')];
    const i = items.indexOf(document.activeElement);
    const next = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
    if (next) next.focus();
  };
  // Until it is placed, a menu on a wide screen is transparent rather than hidden: a hidden element
  // cannot take the focus, and the focus is given before the menu is placed.
  return createPortal(
    <div className={'menu-layer' + (closing ? ' closing' : '')}>
      <div className="menu-scrim" onClick={close} />
      <div ref={ref} className="menu" role="menu" aria-label={label} tabIndex={-1} style={pos || (compact ? undefined : { opacity: 0 })} onKeyDown={onKey}>
        <MenuCtx.Provider value={close}>{children}</MenuCtx.Provider>
      </div>
    </div>, document.body);
}
// A checkable item keeps its tick in a column at the end of the row, so every label in the menu starts
// on the same line, as in a register. The tick is drawn, so it reads in any palette.
export function MenuItem({ icon, checked, danger, onSelect, children, sub, keepOpen, role = 'menuitem', trail }) {
  const close = useContext(MenuCtx);
  const tick = checked != null && !trail;
  return (
    <button type="button" role={role} aria-checked={role === 'menuitem' ? undefined : !!checked} className={'menu-item' + (danger ? ' danger' : '')}
      onClick={() => { if (!keepOpen) close(); onSelect && onSelect(); }}>
      {icon && !tick && <span className="ic" aria-hidden="true">{icon}</span>}
      <span className="tx">{children}{sub && <small>{sub}</small>}</span>
      {tick && <span className="ck" aria-hidden="true">{checked && <svg viewBox="0 0 16 16" focusable="false"><path d="M2.8 8.6 6.3 12 13.2 4.4" /></svg>}</span>}
      {trail}
    </button>);
}
// The name of a group of items, in sentence case, like the field names of a title block.
export const MenuLabel = ({ children }) => <div className="menu-label">{children}</div>;
export const MenuSep = () => <div className="menu-sep" role="separator" />;

// One choice out of a few, as cells that touch; the chosen one is solid.
export function Segmented({ value, onChange, options, label, block, className }) {
  return (
    <div className={'seg' + (block ? ' block' : '') + (className ? ' ' + className : '')} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} title={o.title}>
          {o.icon}{o.label}{o.count != null && <span className="n">{o.count}</span>}
        </button>))}
    </div>);
}

export function Stepper({ value, onChange, min = 1, max = 30, label, lessLabel = '−', moreLabel = '+' }) {
  return (
    <span className="stepper" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={lessLabel}><Minus size={15} strokeWidth={2.4} aria-hidden="true" /></button>
      <output aria-live="polite">{value}</output>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={moreLabel}><Plus size={15} strokeWidth={2.4} aria-hidden="true" /></button>
    </span>);
}

// The key of a hazard: the fill it has on the drawings, solid in progress, hatched when planned.
export function HazardTile({ type, large, planned }) {
  return <span className={'hz-sw hz-' + type + (large ? ' lg' : '') + (planned ? ' plan' : '')} aria-hidden="true" />;
}

// The plate of a place on board, with the sign of its state: 'stop' (work stopped), 'warn' (to put right),
// 'done'. `count` adds the people inside. The words beside it, or the label of its button, say the state too.
export function Plate({ text, tone, size, count, title, className }) {
  return (
    <span className={'plate' + (size ? ' ' + size : '') + (tone ? ' ' + tone : '') + (className ? ' ' + className : '')} title={title}>
      {(tone === 'stop' || tone === 'warn') && <i aria-hidden="true" />}
      <b>{text}</b>
      {count > 0 && <em><svg viewBox="0 0 8 12" aria-hidden="true" focusable="false"><circle cx="4" cy="2.1" r="2.1" /><path d="M.7 5h6.6v7H.7Z" /></svg>{count}</em>}
    </span>);
}
// The plate of a work zone. zi: its analysis (state, people inside).
export function ZonePlate({ zone, deck, zi, size, people, plain }) {
  return <Plate text={plateOf(zone, deck)} tone={plain ? '' : plateTone(zi)} size={size} count={people && zi ? zi.occupants.length : 0} />;
}
// Hazard name; in the bilingual mode the English follows, dimmed.
export function HazardName({ type, lang }) {
  const h = HAZARDS[type];
  return lang === 'bi' ? <>{h.label.fr} <span className="sub-en">/ {h.label.en}</span></> : pick(lang, h.label.fr, h.label.en);
}

// A status in the shape of an ISO 3864 sign, so it reads without colour (styles.css, "Status marks").
// kind: stop (blocked, alarm), warn (to put right), ok (ready, valid), live (in progress), idle (not
// started), done (finished). Decorative unless it gets a label.
export function Mark({ kind, label, large, flash }) {
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' };
  const tick = <path className="c" d="m3.3 6.2 1.8 1.8 3.7-3.9" />;
  return (
    <svg className={'mk mk-' + kind + (large ? ' lg' : '') + (flash ? ' flash' : '')} viewBox="0 0 12 12" focusable="false" {...a11y}>
      {kind === 'stop' && <><circle className="f" cx="6" cy="6" r="5.6" /><rect className="c" x="2.5" y="4.95" width="7" height="2.1" /></>}
      {kind === 'warn' && <><path className="f" d="M6 .9 11.3 10.8H.7Z" /><path className="c" d="M6 4.4v3.1M6 9.2v.05" /></>}
      {kind === 'ok' && <><rect className="f" x=".4" y=".4" width="11.2" height="11.2" />{tick}</>}
      {kind === 'live' && <circle className="f" cx="6" cy="6" r="4.6" />}
      {kind === 'idle' && <circle className="o" cx="6" cy="6" r="4.3" />}
      {kind === 'done' && <><rect className="o" x="1.1" y="1.1" width="9.8" height="9.8" />{tick}</>}
    </svg>);
}

export function Chip({ tone, icon, children, title }) {
  return <span className={'chip' + (tone ? ' ' + tone : '')} title={title}>{icon}{children}</span>;
}
// Where a work stands: planned, in progress, finished. A mark and a word, no box.
export function StatusChip({ status, lang }) {
  const s = STATUS[status];
  const kind = status === 'done' ? 'done' : status === 'progress' ? 'live' : 'idle';
  return <span className="status"><Mark kind={kind} />{pick(lang, s.fr, s.en)}</span>;
}
// How ready a zone is: ready, to prepare (before a start), or the first open issue. Issues are tags in
// the colours of the signs: red when the work is blocked, yellow when it has to be put right.
export function StateChip({ zi, lang }) {
  if (zi.state === 'done') return null;
  if (zi.state === 'ready') return <span className="status ok"><Mark kind="ok" />{pick(lang, 'Prêt', 'Ready')}</span>;
  const list = zi.issues.length ? zi.issues : zi.prep;
  const first = ISSUES[list[0].code];
  const more = list.length > 1 ? ' +' + (list.length - 1) : '';
  if (zi.state === 'prepare') return <span className="status"><Mark kind="idle" />{pick(lang, 'À préparer', 'To prepare')}</span>;
  return <Chip tone={zi.state === 'blocked' ? 'danger' : 'warn'}>{pick(lang, first.sfr, first.sen)}{more}</Chip>;
}

// A pane of the window: a head (title, count, what belongs beside it) and a body that scrolls alone.
export function Pane({ title, count, aside, children, note, className, bodyClass, id }) {
  return (
    <section className={'pane' + (className ? ' ' + className : '')} aria-labelledby={id}>
      <div className="pane-h"><h2 id={id}>{title}</h2>{count != null && <span className="n">{count}</span>}{aside}</div>
      <div className={'pane-b' + (bodyClass ? ' ' + bodyClass : '')}>
        {children}
        {note && <p className="pane-note">{note}</p>}
      </div>
    </section>);
}

// The mark: a ship's bow on its keel block, between the stepped walls of a graving dock.
export function BrandMark({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M0 6h3v6h2.4v6H8v3h8v-3h2.6v-6H21V6h3v18H0Z" />
      <path d="M5.6 1h12.8l-1.2 7.6c-.5 3.2-2.4 5.6-5.2 7.4-2.8-1.8-4.7-4.2-5.2-7.4Z" />
      <path d="M10.4 17.2h3.2V21h-3.2Z" />
    </svg>);
}
