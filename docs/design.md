# DryDock Safety: design system

The interface borrows the look of documents a shipyard already uses and trusts: the general arrangement
and the fire and safety plan on drawing paper, the permit-to-work board in the safety office, and the
safety signs on the dock. It should not look like a SaaS dashboard or a generated template.

Read this page before you change any screen. Tokens and shared primitives live in `src/styles.css`. Each
area has its own stylesheet in `src/styles/`.

## Principles

1. **Ruled cells, not cards.** A panel is a box drawn with rules. Related cells share their borders and
   sit edge to edge, like a title block or a form: no gaps between cells, no shadows, no rounded panels.
   Floating layers are the only exception (menus, sheets, toasts). They get a 1 px `--rule-2` border and
   one soft shadow so they lift off the page.
2. **Colour means safety.** The four ISO 3864 safety colours carry meaning and nothing else:
   - red: stop, alarm, blocked;
   - yellow: warning, to put right;
   - green: safe, ready, valid;
   - blue: what you selected or are acting on.

   Each colour keeps the contrast colour of its sign: white on red, green and blue; black on yellow. The
   rest of the interface is ink on paper, in greys.
3. **Shape before colour.** Every status has the shape of its sign, so it reads in grey too (`Mark` in
   `ui.jsx`):

   | Shape | Meaning |
   |---|---|
   | Red circle with a white bar | stop: blocked or alarm |
   | Yellow triangle with a black edge | warning |
   | Green square | safe or ready |
   | Blue disc | in progress |
   | Hollow circle | not started |
   | Hollow square with a tick | finished |

4. **The drawing is the hero.** The ship drawings follow drafting conventions:
   - ISO 3098 lettering (`--font-draw`, osifont);
   - drafting line weights;
   - frame numbers and a centreline;
   - hatching for hazards;
   - a title block.

   Everything around a drawing stays quiet.
5. **Type does the hierarchy.** Size, weight and the condensed width make the hierarchy, not icons or
   colour.
6. **Text over pictograms.** Use icons only for controls that have no room for a word: close, more,
   disclosure chevron, stepper plus and minus, and the like. No icon in front of headings, list rows,
   readouts or menu items that already have a label. Hazards use their hatch swatch (`HazardTile`), not
   a pictogram.

## Palettes

There are two palettes, as on a ship's bridge. They are set as `data-palette` on `<html>`
(`src/lib/palette.js`), and the choice is kept per device.

- **Day** (`day`, the default) is drawing paper on a grey desk.
- **Night** (`night`) is the dark console.

Use only the tokens. Code that paints colours itself (three.js, canvas) reads them with
`cssVar('--token')` and redraws on the `palettechange` event (`usePalette()`).

| Token | Use |
|---|---|
| `--desk` | page background behind panels |
| `--paper` | panel and sheet background |
| `--paper-2` | header cells, hover, label cells |
| `--paper-3` | pressed, neutral selected |
| `--field` | text field background |
| `--rule` | thin inner rules between rows and cells |
| `--rule-2` | panel frames, control borders (3:1 or more against paper) |
| `--ink` | text, line-work, primary button fill |
| `--ink-2` | secondary text |
| `--ink-3` | tertiary text, units, counts (still AA on paper) |
| `--ink-4` | decoration only (chevrons, disabled) |
| `--sel` | blue fill (white text on it) |
| `--sel-ink` | blue text, outlines and focus rings |
| `--sel-soft` | selected row background |
| `--red`, `--on-red` | red fill and its white text |
| `--red-ink` | red text on paper |
| `--red-soft` | red row tint |
| `--red-flash` | second phase of a flashing alarm |
| `--yellow`, `--on-yellow` | yellow fill and its black text |
| `--yellow-ink` | yellow-brown text on paper |
| `--yellow-soft` | yellow row tint |
| `--green`, `--on-green`, `--green-ink`, `--green-soft` | the same set for green |
| `--hz-hot`, `--hz-confined`, `--hz-height`, `--hz-blast` | hazard hatching |
| `--draw-bg` | drawing sheet |
| `--draw-line` | drawing line-work |
| `--draw-thin` | thin drawing lines |
| `--draw-fill` | drawing fills (hull, structure) |

The old names (`--panel`, `--line`, `--accent`, `--danger` and others) have been removed. Do not bring
them back.

Some tokens belong to one area and are set, for both palettes, at the top of that area's stylesheet:

| Token | File | Use |
|---|---|---|
| `--rail-w`, `--alarm-h` | `styles/shell.css` | width of the navigation rail, height of the alert strip |
| `--sh-float` | `styles/shell.css` | the one shadow, for what floats over the page: menus, sheets, the toast, lists that drop down |
| `--scrim` | `styles/sheets.css` | the veil behind a sheet or dialog |
| `--co-1` to `--co-8`, `--co-other` | `styles/plan.css` | company colours when the plan is coloured by company (`companyColor()` in `src/lib/model.js`) |

**Piping colours.** The piping module keys each system by its pipe marking after ISO 14726: green sea
water, blue fresh water, brown fuel, orange other oils, red fire fighting, black waste, and so on, with the
standard's narrower middle band where it gives one (ballast: green, violet, green). The colours are in
`src/lib/piping/systems.js`. They are identification colours, not safety colours: do not reuse them for
status.

## Type

| Family | Use |
|---|---|
| `--font`: Sofia Sans 400, 500, 600, 700 | reading text, values, buttons |
| `--font-c`: Sofia Sans Condensed 500, 600, 700 | page titles, panel headings, tabs, table heads, alarm tabs |
| `--font-draw`: osifont, ISO 3098 lettering | on the drawings only: room names, frame numbers, title block, dimensions |

- Sofia Sans has proper Bulgarian letterforms when `<html lang="bg">`.
- Scale on a wide screen: 13, 14, 15 (body), 16, 18, 21, 26. On a phone the body is 16. Line height is
  1.3 to 1.4 for text, tighter for headings.
- Use sentence case everywhere in the interface. Capitals belong in the drawings, where ISO 3098
  lettering uses them.
- No tracked-out capital eyebrows above headings.
- Numbers in tables and readouts use `font-variant-numeric: tabular-nums`. Units are smaller and in
  `--ink-3` (`31,7 h`).
- No monospace face.

## Layout and spacing

- Spacing is on a 4 px grid: 4, 8, 12, 16, 20, 24, 32.
- Row height is `--row-h`: 38 px on a wide screen, 44 px on a tablet, 48 px on a phone.
- Control height is `--ctl-h`: 32, 40 or 44 px. Touch targets are at least 44 px on touch screens.
- Radius: panels 0, controls 2 px (`--r`), tags 1 px.
- Rules are 1 px. A heavier rule (2 px `--ink`) marks the top of a title block or the current item. Do
  not use it for decoration.
- Content is left-aligned. Numbers are right-aligned in their column.
- Wide screens: top bar, left rail and content, with a maximum width of 1680 px. Phones: top bar with
  the alarm row under it, content, and a bottom tab bar.

```
┌ mark DryDock Safety │ ROV Vessel 1679, day 10 of 15 │ alarm strip (red tabs) ──────── │ Live │ ⋯ ┐
├────────────┬─────────────────────────────────────────────────────────────────────────────────┤
│ Overview   │ Page title   one-line context                                 segmented / actions │
│ Plan       │ ┌ panel heading ── count ─────────────┐┌ panel heading ───────────────────────┐ │
│ Works      │ │ row                                  ││ row                                  │ │
│ Crew       │ │ row                                  ││ row                                  │ │
│ Costs      │ └──────────────────────────────────────┘└──────────────────────────────────────┘ │
```

## Shared primitives (`src/styles.css`, `src/components/ui.jsx`)

**Panels and lists**

- `Section` is a panel heading cell: condensed bold title, a plain count in `--ink-3`, and actions on the
  right. Put a `.group` (rows) or a `.card` under it.
- A row is `.row` with `.row-main` (`.row-title`, `.row-sub`) and `.row-trail`. Separators are 1 px
  `--rule`.
- A critical row is `.row.crit`: a red tint with a 4 px red bar on the left.
- A selected row uses `--sel-soft` and a 3 px `--sel` bar.

**Status and hazards**

- `Mark kind="stop|warn|ok|live|idle|done"` is the sign-shaped status mark. Use `flash` only for an
  unacknowledged evacuation alarm.
- `StatusChip` shows where a work stands: a mark and a word, with no box.
- `StateChip` shows readiness:
  - ready: a mark and a word;
  - an issue: a tag, red if blocking, yellow if it needs putting right.
- `Chip` is a tag. `danger` and `warn` are filled like signs; the other tones are outlined. Use at most
  one tag per row; other facts are plain text in their own column.
- `HazardTile` is the hazard's hatch swatch, the legend key. Use it in lists, legends and menus.

**Controls**

- `.btn` is outlined. `.btn.primary` is filled with ink, for the main action of a place, once per view.
  `.btn.danger` is filled with red, for destructive actions.
- `.seg` is a segmented control: ruled cells, and the chosen cell is filled with ink.
- `.input` is a text field: white in the day palette, with a focus ring in `--sel-ink`.

## Drawings

All drawings are SVG and use the tokens through classes, never through hex values in attributes.

**Sheet**

- The background is `--draw-bg`, with a 1 px frame.
- Each drawing has a title block (cartouche) in osifont. It only holds facts the app knows: vessel name,
  deck or view name, date, day in dock, number of zones.
- Do not invent drawing numbers or revisions.

**Line weights**

| Weight | Use |
|---|---|
| 1.6 to 2 px | hull outline and shell |
| 1 px | decks, bulkheads and room boundaries |
| 0.5 to 0.75 px in `--draw-thin` | frames, ticks and furniture |

The centreline is a dash-dot line (`stroke-dasharray: 12 3 2 3`) with the CL mark. The base line, the
aft perpendicular and the forward perpendicular are labelled where shown.

**Frame scale**

Frame numbers run along the drawing every 10 frames, with small ticks every 5. Frames are 600 mm apart on
ROV 1679. Use real frames from the data (`src/lib/geo.js`, `src/lib/rov1679.js`).

**Lettering**

- Use osifont, in capitals for room names (ENGINE ROOM, WBT 3P) as on a GA, and sentence case for notes.
- Sizes are fixed on the screen, not scaled with the drawing. Labels that do not fit are left out
  rather than shrunk below 9 px.
- Lettering has a halo in the colour under it (`paint-order: stroke`, 8 px), wide enough to bridge the
  spaces between words, so tank crosses, hatching and the centreline never cut through a name.
- An open deck's name is placed clear of the hatches and houses standing on it and beside the centreline,
  as a draughtsman letters it (`openLabel()` in `src/components/DeckSchematic.jsx`). Only when no place is
  free does it go back to the middle of the area, with a wider halo.

**Hazard zones**

A zone has a hatch pattern and a 1.5 px outline, both in the hazard colour.

| Hazard | Hatch |
|---|---|
| Hot work | single 45° hatch |
| Confined space | cross-hatch |
| Height | yellow and black barrier stripes |
| Blasting | stipple, like grit |

Swatches use the same recipe (`.hz-sw`), so the legend matches.

**Zone state on the drawing**

- A blocked zone gets a red outline and a stop mark.
- A zone to put right gets a warning triangle.
- The selected zone gets a 2.5 px `--sel-ink` outline.
- Labels sit on a small paper box, or outside with a leader line, so hatching never runs through text.

**Orientation**

- The profile has the bow to the right.
- On a wide screen, deck plans are drawn the way a GA draws them: horizontal, bow to the right, aligned
  on the same frame scale as the profile above them.
- On a phone, a deck plan may stand vertical with the bow at the top.

## Motion

Motion only answers a gesture or signals an alarm. There is one exception, the opening.

**Opening.** The overview drawing is plotted once per session, the way a pen plotter draws it:
1. hull line;
2. decks;
3. zones.

It takes 1.2 s or less, and nothing plays under `prefers-reduced-motion`. There is no splash screen.

**Alarms.** An unacknowledged evacuation alarm flashes, 1.1 s steps. The alarm strip rolls when its tabs
do not fit (`AlarmBar.jsx`; keep its behaviour).

**Gestures.** Menus and sheets open in 160 to 220 ms with `--ease-out` and close faster. Pressed states
are instant. Hover changes colour in 100 ms or less.

No fade-and-slide entrances, no animated counters, no hover lifts.

## Copy

- Use sentence case and plain verbs. A button says what it does ("Ouvrir le plan", "Enregistrer").
- No "→" appended to links or buttons. No middle dots joining meta strings (write "ROV Vessel 1679, jour
  10 sur 15"). No emoji. No ⚠ or ✓ characters in text; use `Mark`.
- Every user-facing string goes through `tx(fr, en)`. A new French string also gets its Bulgarian entry
  in the `BG` dictionary of `src/lib/i18n.js`, keyed by the French string. Change existing French strings
  only when you have to, because they are the dictionary keys.

## Things that make a screen look generated

Remove these when you see them:

- coloured icon tiles in front of rows;
- several tags per row;
- big-number tiles with a small label under each;
- gradients and glows;
- shadows on panels;
- the same rounded card for everything;
- capitals eyebrows;
- decorative numbering;
- centred splash screens;
- fade-in on every section;
- placeholder copy.

## Checks before you hand over

1. `npm run lint` has no errors.
2. `npm test` passes.
3. `npm run build` and `npm run build:artifact` succeed.
4. Screenshots at 1440 × 900 and 390 × 844 look right, in both palettes
   (`document.documentElement.dataset.palette = 'night'`).
5. Keyboard focus is visible.
6. `prefers-reduced-motion` stops all non-essential motion.
7. Roles, demo, server mode and the three languages still work.
