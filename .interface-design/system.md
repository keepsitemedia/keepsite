# The office: design system

Scope: `/office/*`, `/sign/*`. The marketing site has its own rules in
`src/styles/global.css` and the brand strategy doc; this file governs the
working screens only.

## Direction

A kept ledger. Paper, ink, one green. Quiet enough that the single late
item is the only thing that stands out. The person is the owner, at the
desk after the morning digest or on a phone between meetings, moving each
client one stage forward.

## Tokens

Defined on `.office` in `src/styles/office.css`, aliasing the site palette:

| Token | Value | Use |
|---|---|---|
| `--paper` | site bg #FBF9F4 | page and header |
| `--paper-inset` | #F5F1E8 | inputs: slightly darker than the page, never lighter |
| `--sheet` | #FFFFFF | forms that group fields, popovers, previews |
| `--sand` | #F2EEE4 | hover fills, code chips |
| `--hairline` / `--hairline-soft` | ink at 14% / 8% | every border |
| `--ink` | #1F2421 | primary text |
| `--pencil` | #55605B | secondary text, field labels |
| `--graphite` | #66706B | tertiary: metadata, hints, table headers (4.87:1 on paper) |
| `--faint` | #B4BAB6 | decoration only: unreached rail stops, out-of-month days |
| `--green` / `--green-deep` / `--moss` | Keep Green | the one accent: current item, done marks, primary button |
| `--clay` / `--clay-tint` | #A24A26 | late, failed, destructive. Nothing else is ever clay |

Spacing: 4px base. Use `--space-0..6` from global.css plus 0.75rem for
control padding. Radius: 6px controls, 8px sheets. Control height 36px
(`--control-h`), 16px font on touch screens only.

Depth: borders only. No shadows anywhere; a popover is a sheet with a
hairline, one level above the page.

Type: Instrument Sans throughout, line-height 1.45. Upright Newsreader
(`h1.file-name`) only for the client's name and the day on the dashboard
and calendar. No italics, ever. Tabular numerals in every table and
ledger. Section headings (`h2`) sit on a hairline rule.

## Patterns

- **Stage rail** (`StageRail.astro`, `.rail`): the pipeline drawn once.
  Green track behind the stops reached, a ringed stop for the current
  stage, the single Advance button under the next stop. Dashboard mode
  hangs client names under each stage. Goes vertical under 52rem.
- **Ledger** (`.ledger` on a `ul`): rows of things due. Tick circle,
  date column with a relative word ("in 7 days", "3 days late" in clay),
  what, quiet actions. `TaskRow` and `MeetingRow` render the rows.
- **Mark** (`Mark.astro`): one dot, four states. Filled green done,
  outline waiting, filled clay late or failed, dashed not started. The
  word beside it carries the detail. Use it for every status; the green
  chip (`.chip`) is only for a stage name in the clients table.
- **Glance** (`.glance`): a client's standing as a ruled band of label
  and mark pairs, built by `attention.mjs`.
- **Fold** (`details.fold`): a section that is there when wanted. Summary
  in ink with a quiet note on the right.
- **Two lists, not a grid** (`.serps` / `.serp-list`, the research compare
  page): when two ranked lists are compared, show them as two lists side by
  side, stacking under 52rem. A shared table row would claim rank 3 on the
  left has something to do with rank 3 on the right. Matches are marked on
  the rows themselves: moss for the same URL, `--paper-inset` for the same
  business with a different page, with a legend.
- **Pop** (`details.pop`): a row's second action, opening a small sheet.
- **Buttons**: `.btn` green for the one primary action on a screen,
  `.btn-quiet` for everything else, `.link-quiet` for row actions,
  `.link-quiet.danger` for delete and void.
- **Notices**: `.error` clay tint, `.notice-ok` moss. The only filled
  colour boxes.

## Rules

- One green, and it means "this one": current nav item, current stage,
  the primary button, a done mark. Never decoration.
- Clay at most where something is actually late, failed or destructive.
- Inputs are inset (darker), not raised (lighter).
- Empty states are a plain sentence in graphite, never italic.
- Say which side a value came from. Where a screen mixes computed values
  with the owner's judgment, label the computed ones automatic and give the
  judgment its own heading and mark; an undecided thing reads "Not decided",
  never a silent default.
- Native date and time pickers stay native, sized to the control height.
- Lists that are the page (`.rail`, `.ledger`) opt out of the site's
  prose measure.

## Client checklists

Scope: `/checklist/*` (the PIN screen and the dashboard). Styles in
`src/styles/checklist.css`, aliasing the site palette in `global.css`;
light and dark both.

### Direction

A run sheet on a desk. The person works with another window open beside
this one (her site builder, her footage folder), so the page is most often
half a screen wide, and she glances back. Without scrolling, at half width
as much as full, it answers: where she is, the next small thing, how much
is left here, and where to go if this one is not for today. Calm, ordered,
a little warm; never busy. Nothing ever shows every step at once, and the
whole list's size is never the first thing she sees.

The mark's three stripes each carry one meaning on this page and nowhere
else: rust is "this one" (the stop she is at and the step she is on, and
nothing else), slate is "settled" (road travelled, stages done, ticks in
browse, the saved dot), mustard is "found" (words a search matched, always
under ink). Ink does the work, including every link, hover, focus ring,
chosen tab and warning.

Words: the house calls a block of work a "sitting"; she never reads that
word. Visible text says "piece" where a noun is needed, or "this one".

### Tokens

Defined on `.cl`:

| Token | Value | Use |
|---|---|---|
| `--sheet` / `--sheet-inset` | site bg / surface-alt | the page; code blocks |
| `--sheet-hover` / `--sheet-press` | ink at 4% / 8% over the sheet | row hover, press |
| `--ink` / `--ink-soft` / `--ink-note` / `--ink-faint` | ink, 80% ink, muted, control border | work, support, margin notes, out of play |
| `--rule-faint` / `--rule` / `--rule-firm` / `--rule-ink` | border at 60%, border, ink at 24%, ink | step rows, section rules, link underlines and table heads, warnings |
| `--control-*` | ground, hover, press, edge, edge-hover | every button and field |
| `--control-chosen` / `--chosen-under` / `--chosen-beside` | pressed-in ground with a 3px ink rule | a chosen filter or time slot |
| `--this-one` / `--settled` / `--found` | rust / slate / mustard | the three meanings above |
| `--track` / `--stop` | 2px / 0.875rem | the road's line and stops |
| `--measure` | 40rem | reading measure |
| `--sit-w` | measure plus two gutters | the sitting's grid track: never wider |
| `--road-w` / `--beside-w` | clamp 15 to 18rem / 15 to 17rem (16rem on a desk) | the rail; the beside column's least width |
| `--r-control` / `--r-sheet` | 6px / site radius | controls / panels that float |

Spacing on the site's `--space-*` steps; `--row-y` (0.75rem) for step and
list rows. Depth: borders only, no shadows; a chosen state is a darker
ground plus a ruled edge, never a fill of ink. Type: Arial for reading,
the label face (Montserrat 700) in sentence case for the few structural
labels (`.cue`), tabular numerals for every count and minute. No
all-caps eyebrows.

### Layout

Three layouts, each its own, not one squeezed:

- Under 42.5em (680px), a phone: the road as a strip on top (name and
  More, the saved line, the stage line, the stops as marks only), the
  sitting, then the beside column ruled off under it with Up next folded
  into "Not this one today".
- From 42.5em, half a screen: the road as a strip across the top (name,
  saved line and More; the stage line; the stops with title and count,
  and Whole list at the strip's end), then two columns: the sitting in a
  track of `--sit-w`, and a sticky beside column (`--beside-w` to 1fr)
  with the time slots, three Up next rows and Also open. The dock opens
  in that column and takes a larger share.
- From 73.75em (1180px), a desk: road rail | sitting | beside. The
  sitting's track never grows past `--sit-w`; the slack goes to the beside
  column (its run list caps at 24rem, the dock takes all of it) and, past
  100rem, to the page's own margins. The three column tops share one line.

Tables and paste-in code stay inside the sitting's column and scroll
inside themselves; the page never scrolls sideways.

### Patterns

- **Road** (`Road.astro`, a `<header>` holding the h1, the saved line and
  `<nav aria-label="Stages">`): the stages as one route. Each stop is a
  button that opens browse at that stage (its title says so); a mark on
  the track (filled slate done, slate ring begun, rust ring with a dot
  here, hollow ahead), the stage name and "3 of 21". The head leads with
  the stage line, "Cleanup sprint: 0 of 21 done, about 5 h": hours appear
  for the current stage only. The whole list's count and time wait behind
  "Whole list" at the route's foot, closed by default and remembered per
  device. "Today: n steps" shows beside the stage line once above zero.
- **More** (`.more`): below the desk the tools (Browse all, Reference,
  Ongoing habits, the client's links, Copy a link back to this one,
  Keyboard shortcuts) fold behind one bordered More button; Escape or a
  click elsewhere folds them. On the rail they are a plain list at its
  foot.
- **Sitting** (`Sitting.astro`): a sticky head with the stage, the title
  and the tally ("2 of 5" over "10 min left") in a column of its own. The
  step she is on carries a rust mark in the margin, the same rust as her
  stop. Ticked steps go to `--ink-note`, never struck through. The last
  step has no rule; the foot's rule closes the list.
- **Foot**: Previous and Next, quiet and in ink, as two named halves; one
  alone spans the row from the left, its title cut with an ellipsis and
  given whole in `title`. Beside the sitting (half a screen up, dock
  closed) Next is left out, because Up next's first row names the same
  piece; on a phone, or with the dock open, it stays. Then "Stuck on a
  step?".
- **Stuck?**: one panel for every "Stuck?" (each step's, and the foot's),
  moved under whichever asked; the subject is "{title}: {step's first
  line}" or the title alone, cut to 120 characters (`help.mjs`). The
  per-step button is visible at rest on the current step and on touch,
  elsewhere on hover or focus; it is named "Stuck on this step" and
  described by the step's own text, never a copy of it.
- **Run rows** (`.run-row`, browse results): what on the left, minutes in
  a right-hand column, where underneath. Used for Up next, Also open and
  browse; reuse them for any short list of things to open.
- **Beside** (`Beside.astro`): the four time slots, Up next (five on a
  desk, three narrower, in suggested order), Also open: every open
  alongside piece Up next does not list at that width (`alsoOpen` in
  `order.mjs`), so none is listed twice or drops out of sight.
- **Dock** (`.dock`): Reference and Ongoing habits open in the beside
  column from half a screen up, with tabs (region named after the open
  one), a filter that hides down to a table row and marks matches, a Jump
  to list of entry titles, a Widen/Narrow toggle and Close. It opens at
  its top. Entries are landing places: a firm rule above a `--step-1`
  title. On a phone the panels sit folded at the foot of the page.
- **Copyable** (`code.copyable`): a dotted `--rule-firm` underline at
  rest and "Click to copy" as its title; it copies on click, Enter or
  Space and says "Copied".
- **Search**: a word matches where a word of the text starts with it
  (`wordStart` in `filter.mjs`), in browse, its snippets and the dock's
  filter alike.

### Rules

- Rust only for the current stop and the current step. Links are ink with
  a `--rule-firm` underline; hover underlines in ink. Warnings ("Not
  saved", the status line) are an ink rule with bold text.
- Every control has hover, active, focus-visible and disabled states; the
  focus ring is the same ink double ring everywhere, fields included.
- Keys: Space and the arrows are never the page's except on a step's box;
  `j`/`k`/`x`/`n`/`p`/`b`/`r`/`/`/`?` can be turned off in the ? sheet
  (remembered per device), leaving only Escape.
- Motion only in answer to her, 300ms or less, none under reduced motion.
- Sticky regions never cover the step she is on: the sitting head sets
  `--head-h`, which drives `scroll-padding-top` and each row's
  `scroll-margin-top`.
- Empty and end states say what happened and what to do next in one
  plain sentence.
