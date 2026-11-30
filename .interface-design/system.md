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
else: rust is "this one" (the stage she is in and the step she is on, and
nothing else), slate is "settled" (plan travelled, stages done, ticks in
the whole plan, the saved dot), mustard is "found" (words a search matched, always
under ink). Ink does the work, including every link, hover, focus ring,
chosen tab and warning.

Words. One name for each thing, everywhere she reads or hears it (text,
aria labels, titles, status messages, the key sheet):

| She reads | Code says | Never in the page |
|---|---|---|
| task | sitting | sitting, piece |
| step | step | |
| stage | stage | |
| the plan (the stages in order) / the whole plan (the outline) | road / browse | road, browse, dock, beside, alongside |

Time is said in full: "15 minutes", "about 2 hours", "1 minute ago";
no "min", "h" or other abbreviations. The CLI's own output may keep the
house words.

The self-explanation rule: every visible label and control must tell
someone who has read nothing what it is and what pressing it does. A
label is a plain statement of what happens ("See the whole plan", "Back
to my task", "Go to the task we suggest instead"); where a label alone
cannot carry it, one helper line sits under it in small `--ink-note`
text (`.helper`), never in a box. No bare icons, no abbreviations, no
code words. Before adding a control, read it cold: if it needs the
background, reword it.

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
| `--track` / `--stop` | 2px / 0.875rem | the plan's line and stage marks |
| `--measure` | 40rem | reading measure |
| `--sit-w` | measure plus two gutters | the task's grid track: never wider |
| `--road-w` / `--beside-w` | clamp 15 to 18rem / 15 to 17rem (16rem on a desk) | the plan's rail; the side column's least width |
| `--r-control` / `--r-sheet` | 6px / site radius | controls / panels that float |

Spacing on the site's `--space-*` steps; `--row-y` (0.75rem) for step and
list rows. Depth: borders only, no shadows; a chosen state is a darker
ground plus a ruled edge, never a fill of ink. Type: Arial for reading,
the label face (Montserrat 700) in sentence case for the few structural
labels (`.cue`), tabular numerals for every count and minute. No
all-caps eyebrows.

### Layout

Three layouts, each its own, not one squeezed:

- Under 30em (480px), a phone: a strip on top (name and "Look something
  up", the saved line, "The plan, in order" with "See the whole plan", the
  stages as numbered marks with "You are here" under hers, "Overall
  progress"), the task, then the side column ruled off under it with
  "After this task, in order" folded into "Not this task today?". From 30em
  to 42.5em the strip names each stage too.
- From 42.5em, half a screen: the strip across the top (name, saved line
  and "Look something up"; the plan's heading and hint with "Overall
  progress" and "See the whole plan" at its right; the stages with number,
  name, "You are here" and count; the summary of her stage under them),
  then two columns: the task in a track of `--sit-w`, and a sticky side
  column (`--beside-w` to 1fr) with "Short on time?", three rows of "After
  this task, in order" and "You can do these any time". Reference opens in
  that column and takes a larger share.
- From 73.75em (1180px), a desk: plan rail | task | side column. The rail
  lists every stage with its summary and her stage's hours, then "See the
  whole plan" and "Overall progress", then the tools under "Look something
  up". The task's track never grows past `--sit-w`; the slack goes to the
  side column (its run list caps at 24rem, Reference takes all of it)
  and, past 100rem, to the page's own margins. The three column tops share
  one line.

Tables and paste-in code stay inside the task's column and scroll inside
themselves; the page never scrolls sideways.

### Patterns

- **The plan** (`Road.astro`, a `<header>` holding the h1, the saved line
  and `<nav aria-labelledby="h-plan">` headed "The plan, in order" with
  the hint "Click a stage to see its tasks."): the stages numbered 1 to N
  as one route. Each stage is a button that opens the whole plan at that
  stage (title and hidden text say so); a mark on the track (filled slate
  done, slate ring begun, rust ring with a dot hers, hollow ahead), "1.
  Cleanup sprint", "You are here" in words on hers, and "0 of 21 done"
  ("All 21 done" when finished). A stage's optional `summary` (content,
  one line, 140 characters) shows under each stage on the rail; narrower,
  only hers shows, under the strip. Hours show for her stage only, on the
  rail. "Overall progress" folds the whole job's figures: "Everything: 0
  of 142 tasks done", the time in all, and steps ticked today; closed by
  default, remembered per device.
- **Look something up** (`.more`): the tools, each a name over a short
  note: Reference ("How-tos and keyword lists"), Ongoing habits ("Things
  to keep doing once you're finished"), the client's links ("Opens in a
  new tab"), Copy a link back to this task, Keyboard shortcuts, How this
  works. Below the desk they fold behind one bordered button of that name;
  Escape or a click elsewhere folds them. On the rail they are a plain
  list at its foot under the same heading.
- **How this works** (`.intro`): four short lines at the top of the task
  column (the list is in order; do the task shown and tick as you go,
  ticks save and follow her; short on time, pick a time; stuck, email the
  help address) and one "Got it". Shown until Got it on this device
  (`ks-cl-intro`); the tools reopen it. The only bordered panel besides
  the help panel.
- **Task** (`Sitting.astro`): above the title the role, an `h2`: "Do this
  now" for the suggested task, otherwise "You chose this task", "This task
  is done" or "You skipped this task", with "Go to the task we suggest
  instead" beside it (and "Back to the whole plan" when opened from it).
  A sticky head with the title and the tally ("2 of 5 steps done" over
  "10 minutes left"); under it two plain sentences: "On your Home page.
  About 15 minutes, 5 steps." and "Stage 1 of 5, Cleanup sprint. Task 3 of
  21 in this stage." (`plan.mjs`). The step she is on carries a rust mark
  in the margin, the same rust as her stage. Ticked steps go to
  `--ink-note`, never struck through. A skippable task says what skipping
  does beside its button.
- **Foot**: "Previous task" and "Next task", quiet and in ink, as two
  named halves; one alone spans the row from the left, its title cut with
  an ellipsis and given whole in `title`. Beside the task (half a screen
  up, Reference closed) Next is left out, because the first row of "After
  this task, in order" names the same task; on a phone, or with Reference open,
  it stays. Then "Stuck on this task?".
- **Stuck**: one panel for every Stuck button (each step's, and the
  foot's), moved under whichever asked; the subject is "{title}: {step's
  first line}" or the title alone, cut to 120 characters (`help.mjs`).
  The per-step button reads "Stuck on this step?" from half a screen up
  and "Stuck?" on a phone; it is visible at rest on the current step and
  on touch, elsewhere on hover or focus, named "Stuck on this step" and
  described by the step's own text, never a copy of it.
- **One time per task**: a task shows its estimate ("30 minutes") until
  she begins it, then its minutes left ("10 minutes left"), in its head,
  the foot, every side list and the plan rows alike (`taskTime`). Only
  the fact sentence under the title keeps the estimate, as "About".
- **The plan's button**: "See the whole plan" sits directly under (or, on
  the strip, beside) "The plan, in order", above the stages, so any
  number of stages leaves it on the first screen; while the plan is open
  it reads "Back to my task". On a phone the numbered stages give way to
  one line: "Stage 1 of 4: Cleanup sprint, 0 of 2 done".
- **Copy hint**: a task with any copyable value says "Click (Tap on touch)
  any dotted-underlined value to copy it." once, above its first step.
- **Time slots**: four across, or two by two where the column is under
  21rem, so a three-figure count never wraps; a slot with nothing reads
  "no tasks" in `--ink-note` on the inset sheet and is disabled. The
  plan-order list is ruled off below them. On a phone the fold's label
  follows the list ("Tasks that take 16 to 30 minutes").
- **Run rows** (`.run-row`): what on the left, minutes in a right-hand
  column, the place underneath ("On your Home page"). Used for "After
  this task, in order" and "You can do these any time"; reuse them for any
  short list of tasks to open.
- **Side column** (`Beside.astro`): "Short on time?" with "Pick how long
  you have and we'll list tasks that fill it." and the four time slots.
  Each time is a band, not a ceiling (`FIT_TIMES` and `timeBand` in
  `order.mjs`): 5 is 1 to 5 minutes, 15 is 6 to 15, 30 is 16 to 30, 45 is
  31 to 45, the lower bound taken from the time before, so a task sits
  under one time only and a part-done task moves down as its minutes left
  shrink. Each slot shows its band's count ("15 minutes / 9 tasks"; "no
  tasks" and disabled when empty; one sentence instead of the slots if
  every band is empty). Picking a time never changes the task on screen:
  the list becomes "Tasks that take 6 to 15 minutes" ("…5 minutes or
  less" for the first), in plan order, five shown, "Show all 35" opening
  the whole plan with the same band, the task on screen marked "On screen
  now". Under the list, the other way to spend the time: "Or work in
  order: in 30 minutes you could finish the next 2 tasks, “A” and “B”."
  (a ceiling, from the task on screen when open; left out when empty or a
  single task already listed). "Show the plan order again" or the same
  time again goes back; when ticks empty the band, "Nothing left takes 6
  to 15 minutes. Showing the plan order again." is shown and said. The
  pick lasts for the visit only. Unpicked, the list is "After this task,
  in order" (five on a desk, three narrower). Then "You can do these any
  time" with its helper: every open any-time task the first list does
  not show (`alsoOpen` in `order.mjs`), so none is listed twice or drops
  out of sight.
- **Reference panel** (`.dock`): Reference and Ongoing habits open in the
  side column from half a screen up, with tabs (region named after the
  open one), a search that hides down to a table row and marks matches,
  "Go straight to" with entry titles, "Make wider"/"Make narrower" and
  Close. It opens at its top. Entries are landing places: a firm rule
  above a `--step-1` title. On a phone the panels sit folded at the foot
  of the page.
- **The whole plan** (`Browse.astro`): the answer to "what do I do in
  what order". Its heading, "Back to my task", one sentence on how to read
  it; then "Find a task": search, Show (All tasks / Still to do / Done),
  Stage, Place, Type of work, Time (the same bands in the same words,
  "5 minutes or less", "6 to 15 minutes", "16 to 30 minutes", "31 to 45
  minutes": open tasks by minutes left, so counts agree with the side
  column; a value that is no band narrows nothing) and Order, folded behind "Search or
  narrow the plan" on a phone. Under them the outline: each stage a
  disclosure button ("Stage 1: Cleanup sprint", "You are here", "0 of 21
  done") with its summary, opening its tasks in plan order (main line,
  then any-time tasks), each numbered with title, minutes, place and its
  state in words: Done, Do this now (bold ink), Open, Open, any time,
  Waiting on “title” (with the waiting note and "Finish “title” first,
  then this one opens."), Skipped. Her stage opens by default; a search
  or a choice opens every stage with a match and hides the rest; "Show
  the whole plan again" resets. "Shortest first" flattens the outline
  into one list, ten at a time. Choices are not remembered: the plan
  always opens whole.
- **Copyable** (`code.copyable`): a dotted `--rule-firm` underline at
  rest and "Click to copy" as its title; it copies on click, Enter or
  Space and says "Copied". Code blocks carry "Copy this text".
- **Search**: a word matches where a word of the text starts with it
  (`wordStart` in `filter.mjs`), in the whole plan, its snippets and the
  Reference search alike.

### Rules

- Rust only for her stage's mark and the current step. Links are ink with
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
  plain sentence. With nothing open because the rest waits, the task
  column says so and points to the whole plan.
- Helpers are small secondary text under the thing they explain, never
  boxes; no card, icon or colour is added for decoration.
