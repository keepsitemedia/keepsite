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
this one (her site builder, her footage folder) and glances back. The page
answers at a glance: where she is, the next small thing, how much is left,
and where to go if this one is not for today. Calm, ordered, a little
warm; never busy. Nothing ever shows every step at once.

The mark's three stripes each carry one meaning on this page and nowhere
else: rust is "this one" (the stop she is at, the step she is on, the next
sitting), slate is "settled" (road travelled, stages done, ticks in
browse), mustard is "found" (words a search matched, always under ink).
Ink does the work.

### Tokens

Defined on `.cl`:

| Token | Value | Use |
|---|---|---|
| `--sheet` / `--sheet-inset` | site bg / surface-alt | the page; code blocks |
| `--sheet-hover` / `--sheet-press` | ink at 4% / 8% over the sheet | row hover, press |
| `--ink` / `--ink-soft` / `--ink-note` / `--ink-faint` | ink, 80% ink, muted, control border | work, support, margin notes, out of play |
| `--rule-faint` / `--rule` / `--rule-firm` / `--rule-ink` | border at 60%, border, ink at 24%, ink | step rows, section rules, ahead track, table heads |
| `--control-*` | ground, hover, press, edge, edge-hover, focus | every button and field |
| `--control-chosen` / `--chosen-under` / `--chosen-beside` | pressed-in ground with a 3px ink rule | a chosen filter or time slot |
| `--this-one` / `--settled` / `--found` | rust / slate / mustard | the three meanings above |
| `--track` / `--stop` | 2px / 0.875rem | the road's line and stops |
| `--measure` | 40rem | reading measure; tables and code may run wider |
| `--road-w` / `--beside-w` | clamp 15 to 18rem / 18 to 22rem | the desk's side columns |
| `--r-control` / `--r-sheet` | 6px / site radius | controls / panels that float |

Spacing on the site's `--space-*` steps; `--row-y` (0.75rem) for step and
list rows. Depth: borders only, no shadows; a chosen state is a darker
ground plus a ruled edge, never a fill of ink. Type: Arial for reading,
the label face (Montserrat 700) in sentence case for the few structural
labels (`.cue`), tabular numerals for every count and minute. No
all-caps eyebrows.

### Layout

- At 1180px and wider: road (sticky) | sitting | beside (sticky).
- From 960px: road as a rail | sitting, with the beside column folded
  under the sitting.
- Below 960px: the road lies across the top as a strip; one column.

### Patterns

- **Road** (`Road.astro`, `.road`, `.stops`): the stages as one route.
  Each stop is a button that opens browse at that stage; a mark on the
  track (filled slate done, slate ring begun, rust ring with a dot here,
  hollow ahead), the stage name, "3 of 21" and its time left. Solid slate
  track behind finished stages, dashed ahead. The head carries the count,
  "Today: n steps" (hidden at zero) and the saved line; the whole list's
  time sits quietly at the foot, never at the top. Vertical as a rail,
  horizontal as a strip.
- **Sitting** (`Sitting.astro`): a sticky head with the stage, the title
  and the tally ("2 of 5" over "10 min left") in a column of its own. The
  step she is on carries a rust mark in the margin, the same rust as her
  stop. Ticked steps go to `--ink-note`, never struck through. Previous
  and next close the sitting as two named halves.
- **Run rows** (`.run-row`, browse results): what on the left, minutes in
  a right-hand column, where underneath. Used for Up next, Also open and
  browse; reuse them for any short list of things to open.
- **Beside** (`Beside.astro`): the four time slots, Up next (five, in
  suggested order, carrying on from the top), Also open. Narrower, Up
  next folds back into "Not this one today".
- **Dock** (`.dock`): Reference and Ongoing habits open in the beside
  column on a desk, with tabs, a filter that hides down to a table row
  and marks matches, a Widen/Narrow toggle that gives the dock the larger
  share, and Close. Narrower, the same panels sit folded at the foot.
- **Copyable** (`code.copyable`): an inline value copies on click or
  Enter and says "Copied"; it only looks pressable when pointed at or
  focused.

### Rules

- Rust only for the current thing or the next sitting. Secondary links
  are ink with a firm underline and turn rust on hover.
- Every control has hover, active, focus-visible and disabled states.
- Motion only in answer to her, 300ms or less, none under reduced motion.
- Sticky regions never cover the step she is on: the sitting head sets
  `--head-h`, which drives `scroll-padding-top` and each row's
  `scroll-margin-top`.
