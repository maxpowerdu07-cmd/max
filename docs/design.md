# DryDock Safety: design

DryDock Safety is a tool for the people who run the safety of a ship in dry dock: a coordinator at a desk
with two screens, foremen with a tablet, workers with a phone in a coverall pocket. It looks like the two
things those people already read all day: naval architecture software, with its general arrangement on a
slate ground, and the plates and signs screwed to the ship herself.

Read this page before you change a screen. Tokens and shared classes are in `src/styles.css`; each area has
its own stylesheet in `src/styles/`.

## The four decisions

1. **The drawing is the screen.** The ship is drawn once, in metres, and that drawing is the overview, the
   plan, the opening, the sign-in screen and the daily report. Zones, plates and people stand on it. Lists
   sit beside it and never replace it.
2. **The plate names the place.** Every place is written on an engraved plate: `WBT 3P`, `MOON POOL`,
   `HULL S`. The plate is the same in the three languages, on the drawing, in the alarm band, in the
   registers, at the head of a zone and on the printed report. It is the one strong element. Everything
   around it stays quiet.
3. **Colour belongs to the signs.** Red, yellow and green say stop, put right and ready. Four colours name
   the hazards. A yellow cursor marks the present time. The interface itself is slate, ink and white: a
   selected thing gets an ink outline or a lighter ground, never an accent colour.
4. **Panes that touch.** The window is divided once, edge to edge, and each pane scrolls alone. There are no
   cards, no gaps between panels, no shadows except under what floats (menus, sheets, the toast).

## Palettes

There are two, set as `data-palette` on `<html>` by `src/lib/palette.js` and kept on the device.

- **Night** (`night`, the default): slate panes, pale line-work. The ground of naval software.
- **Day** (`day`): the same dark bars, light panes, black line-work on white. For a bright office and for
  print.

Use the tokens only. Code that paints by itself (three.js) reads them with `cssVar('--token')` and draws
again on the `palettechange` event.

| Token | Use |
|---|---|
| `--bar`, `--bar-2`, `--bar-line`, `--bar-ink`, `--bar-ink-2` | top bar, status bar, phone tabs: dark in both palettes |
| `--pane`, `--head` | ground of a pane, head of a pane or a tool bar |
| `--hover`, `--press`, `--sel` | a row under the pointer, pressed, selected |
| `--field` | inside a text field, behind a bar of a chart |
| `--rule` | the line between two panes or two rows |
| `--edge`, `--edge-2` | the border of a control; the second one on a head or a tool bar |
| `--ink`, `--ink-2`, `--ink-3` | text, secondary text, units and captions |
| `--solid`, `--on-solid` | the chosen segment and the main button |
| `--paper`, `--pen`, `--pen-2`, `--wl` | a drawing: ground, heavy line, light line, waterline |
| `--stop`, `--warn`, `--go`, and their `-ink`, `-soft`, `--on-…` | the signs, their text and the ground of a row they concern |
| `--plate`, `--plate-ink` | the engraved plate, the same in both palettes |
| `--hz-hot`, `--hz-confined`, `--hz-height`, `--hz-blast` | the hazards; `--on-hz`, `--on-blast` for text on them, `--tube` for scaffolding drawn in thin lines |
| `--cursor` | the present time on a clock or a calendar |
| `--focus` | the keyboard focus |
| `--co-1` to `--co-8`, `--co-other` | companies, when the plan is coloured by company |

These values are computed, not judged by eye. Text has 4.5:1 or more on every ground it stands on, control
borders 3:1 or more. The four hazard colours stay apart for colour-blind readers (ΔE 12 or more between any
two, in both palettes) and are always written out beside the colour. The yellow of the signs cannot reach 3:1 on
white, so thin yellow lines use `--tube`. If you change a colour, compute again.

**Pipes.** The piping module colours each system by its marking after ISO 14726, with the narrow middle band
where the standard has one (`src/lib/piping/systems.js`). These colours identify a fluid. Do not reuse them
for a state.

## Type

| Family | Where |
|---|---|
| Arimo 400 and 700 (`--font`) | everything in the interface |
| Jost 900 (`--font-plate`) | plates, the count of alarms, the clock of a gas test |
| osifont (`--font-draw`), ISO 3098 lettering | on the drawings: room names, frame numbers |

- Three sizes do the work: `--fs`, `--fs-s`, `--fs-l`. They are 13, 12 and 15 px at a desk, 14, 13 and 15 on
  a tablet, 15, 13 and 17 on a phone. Hierarchy comes from weight and from the ground, not from size.
- Sentence case. Capitals are for plates, room names and the names of the views, as on a drawing.
- `tabular-nums` wherever figures stand in a column. A figure stays with its unit: durations use no-break
  spaces, and a range of frames is never cut at the end of a line.
- The fonts are in `src/assets/fonts` with their licences. Only the letters used are kept in each file.

## Layout

- **Desk and tablet (900 px and more).** Top bar with the five views, the alarm band, the view, the status
  bar. The page itself does not scroll. A view is a grid of panes with a 1 px rule between them.
- **Phone.** The same parts stacked: ship and day in the top bar, the alarm band, the panes one after the
  other, five tabs at the bottom. The page scrolls between the bars.
- Rows are 34 px high at a desk, 46 on a tablet, 52 on a phone (`--row-h`); controls 30, 44 and 44
  (`--ctl-h`). A finger always has 44 px.
- Everything is aligned on the left edge of the pane (`--pad`, 14 px). In a list, plates share one column and
  texts another. Figures are right-aligned.
- Corners are square. Controls have a 2 px radius so that they read as controls.

```
┌ mark  Aperçu  Plan  Travaux  Équipe  Coûts                 ROV Vessel 1679 ▾   ● En direct   ⋯ ┐
│ ▲ 6  [MOON POOL] Conflit avec WBT 3P   [WBT 3P] Test gaz en retard   [WBT 3P] Permis manquant … │
├───────────────────────────────────────────────────────────────────────┬────────────────────────┤
│                                                                       │ À traiter 6            │
│   the ship in profile, zones on her, plates above and below           │ [plate] reason         │
│                                                                       ├────────────────────────┤
├───────────────────────────────────────────────────────────────────────┤ En zone 7              │
│ Validités   gas tests, permits and fire watches on the clock          │ Journal                │
└ Cale jour 10 sur 15 │ En zone 7 │ Fire watch 2 postés, 1 libre │ Prochaine échéance [WBT 1P] ── ┘
```

## Parts (`src/styles.css`, `src/styles/signs.css`, `src/components/ui.jsx`)

- **Plate** (`Plate`, `ZonePlate`). Cream plate, black Jost, a sign tile at its left end when the work is
  stopped or something has to be put right, a black tile with a head count at its right end when people are
  inside. The text comes from `plateOf()` in `src/lib/plate.js`: the compartment and its side, never a
  sentence.
- **Sign** (`Mark`). Each state has the shape of its sign, so it reads without colour: red disc with a bar
  (stopped), yellow triangle (to put right), green square with a tick (valid), plain disc (in hand), ring
  (not started), square outline with a tick (finished).
- **Hazard key** (`HazardTile`). A square of the hazard's colour, hatched while the work is only planned: the
  same fill as on the drawing.
- **Pane** (`Pane`): a head with a title, a count and one action, then rows. `.ln` is a row with a sign or a
  plate, a text and a value. `.tbl` is a register. `.kv` is a name and its value on one line.
- **Controls**: `.btn` (outlined; `.primary` once per place; `.danger` for what cannot be undone), `.seg`,
  `.input`, `.stepper`, `.switch`, the slider. Icons only stand where there is no room for a word: close,
  more, zoom, remove.
- **Sheet**: a dialog at a desk, a sheet from the bottom edge on a phone. The zone sheet on the plan is not
  modal: the drawing stays in use behind it.

## Drawings (`src/components/drawing/`)

The line-work of the ship is data in metres: `ship-profile.js` for the profile, `ship-decks.js` for the eight
decks, x from the aft perpendicular, y to starboard, z above the base line. `frame.js` gathers what there is to
draw of any vessel; one without line-work gets a plain hull of her length and beam and the rooms the AI read.

- **One scale.** Length, breadth and height share one scale, computed for the space there is. Line widths are
  set in pixels divided by that scale, so a line has the same weight on a phone and on a wide sheet: the hull
  heaviest, then decks and bulkheads, then equipment, then the finest lines, which are left out when the scale
  is too small to separate them.
- **Order.** The plan is one sheet, as a general arrangement is: the profile on top, then the decks from the
  bridge down, all on the same frame scale, bow to the right. On a phone one deck fills the screen, bow up,
  under a small profile that shows its level.
- **Hazards.** Solid colour while the work is in hand, hatched while it is planned, a dashed outline when it is
  finished. Working at height is the scaffolding itself, drawn on the hull. Blasting is a grit pattern. The line-work
  stays visible over the fill.
- **Plates.** On the profile they stand in rows above and below the ship, each as near as possible to its zone,
  with a leader. On a deck a plate lies in its zone when it fits, else beside it with a leader. A plate never
  covers another plate, a grip or the name of a room when there is a free place (`layout.js`).
- **Room names.** Lettered in the room at 9 px or more, on two lines or along the room when it is narrow. A
  name moves aside for a plate. If it still does not fit it is left out: it is never cut and never shrunk.
- **Editing.** A selected zone has an ink outline and four grips. Drag it, pull a corner, or move it with the
  arrow keys (Shift for larger steps); its size is also on two sliders in the zone sheet. Two works that are too
  close show the distance in metres between them.

## The ship in 3D (`src/components/scene/`, `src/components/Vessel3D.jsx`)

A solid model with inked edges, in neutral greys over a dull antifouling red, standing on her blocks in the
dock. The side the viewer looks at is cut open to show decks, bulkheads and zones; `Extérieur` closes it. The
frame scale is painted on the dock floor. Plates stand in rows above and below the ship, as on the profile. The
ship and the piping model are framed as tightly as the plates and buttons allow (`fit()` in `view3d.js`). The
picture is drawn only when something changes, to spare tablet batteries.

There is one tool bar on the plan, and it stays in place. The 3D ship and the piping module put their tools in it,
beside the switch between the views; piping also puts its panel in the inspector.

The piping module (`src/views/Piping.jsx`, `src/components/pipe3d.js`) uses the same camera and the same ink. The
line or plate that is selected takes its marking colour or a pale steel; the rest turns to glass.

## Charts

- **Validity** (`Validity.jsx`): one lane for each gas test, permit and fire watch, on the clock. Each lane is
  named and ends with its time, so nothing has to be read off the axis. What has run out goes on in red up to
  now.
- **Dock calendar** (`DockCalendar.jsx`): one column a day. Time in dock and work done are drawn on the same
  length, so that the gap between the two is the delay. Hired items lie under the same days.
- Bars start from the same line, are 4 to 14 px thick and carry their value in text. One axis per chart.

## The opening (`src/components/Opening.jsx`, `src/lib/opening.js`)

The app opens on the operation it is about: the ship comes in over the lying gate, the gate swings up, the
water goes down and sets her on her blocks. Then the drawing moves to its place in the overview, because it is
the same drawing. It lasts 2.1 seconds, plays once per session, stops at the first touch or key, and does not
play under `prefers-reduced-motion`. The app underneath is ready the whole time.

It is the only choreographed moment. Elsewhere motion answers an action (a sheet, a menu, a flight of the 3D
camera) or an alarm: the band rolls by itself when its tabs do not fit, and stops under the
pointer, a finger or the focus. Sheets and menus take 160 to 220 ms, the camera 400 to 900 ms. No entrance
effects, no counters, no hover lifts.

## Paper

- **Daily report** (`Sheets.jsx`, `styles/report.css`): a white page in both palettes, one A4 page for an
  ordinary day, with the profile and its plates. The exported file carries its styles and its fonts, and prints
  its colours.
- **Sample permits and gas tests** (`src/lib/sampleDocs.js`) are ruled yard forms, marked as samples.
- **Icon**: the bow on its keel block between the walls of a graving dock, black on plate cream.

## Words

- Plain verbs. A button says what it does and keeps its name in the message that follows.
- Say it once. No title that repeats the tab, no sentence that explains a list, no caption under a figure that
  is already named.
- No arrows after links, no middle dots between facts, no emoji. A list of facts takes commas.
- Every text goes through `tx(fr, en)`. A new French text needs its Bulgarian entry in the `BG` dictionary of
  `src/lib/i18n.js`, under the French string. Do not change an existing French string without its key.

## What makes a screen look generated

Take these out when you see them: rounded cards in a grid, an icon in a coloured tile before each row, a big
figure over a small label, several tags on a row, gradients and glows, a shadow on a panel, small capitals above
a title, numbered sections, a page title with a subtitle that explains it, a logo on an empty splash screen,
sections that fade in, invented figures.

## Before you hand over

1. `npm run lint`, `npm test`, `npm run build` and `npm run build:artifact` pass.
2. The screens look right at 1440 × 900, 1112 × 834 and 390 × 844, in both palettes and in the three languages.
3. No page scrolls sideways at 390 px. Every control has 44 px under a finger and a visible keyboard focus. A
   dialog gives the focus back to the control that opened it, or to the button of the menu it came from.
4. `prefers-reduced-motion` stops the opening, the band and the camera flights.
5. Demo, sign-in, roles and the exported report still work.
