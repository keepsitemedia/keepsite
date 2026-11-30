// The whole plan: every stage in order with its tasks, closed until she
// asks. Rows are rendered once on the server, inside their stages; a
// search or a choice only hides rows, and sorting by length moves them
// into one list and back.
import { matchSitting, sortSittings, facetCounts, wordStart } from '../../../netlify/functions/lib/checklist/filter.mjs';
import { snippet } from '../../../netlify/functions/lib/checklist/snippet.mjs';
import { sittingLeft } from '../../../netlify/functions/lib/checklist/estimate.mjs';
import { FIT_TIMES, timeBand } from '../../../netlify/functions/lib/checklist/order.mjs';
import { stageTasks, stateWords, stopCount, waitingOn, waitSentence, planCount } from '../../../netlify/functions/lib/checklist/plan.mjs';
import { page, one, all, render, onRender, view, stateOf, stateById, nextOf, returnFocus, type Item, type State } from './state';
import { openSitting, timeOf } from './sitting';

type Status = 'all' | 'todo' | 'done';
type Sort = 'suggested' | 'shortest';
type Filters = {
  q: string; status: Status; where: string | null; kind: string | null;
  stage: string | null; minMinutes: number | null; maxMinutes: number | null; sort: Sort;
};
const PAGE = 10;
const DEFAULTS: Filters = { q: '', status: 'all', where: null, kind: null, stage: null, minMinutes: null, maxMinutes: null, sort: 'suggested' };
const FACETS = ['where', 'kind'] as const;

let browse: HTMLElement;
let heading: HTMLElement;
let search: HTMLInputElement;
let flat: HTMLElement;
let countEl: HTMLElement;
let emptyEl: HTMLElement;
let moreBtn: HTMLButtonElement;
let barClear: HTMLButtonElement;
let rows: Map<string, HTMLElement>;
let items: Item[];
// Each stage's row list and its tasks in plan order.
let stageLists: { id: string; el: HTMLElement; ids: string[] }[];

const selectOf = (name: string) => one<HTMLSelectElement>(`select[data-f="${name}"]`, browse);

let filters: Filters = { ...DEFAULTS };
let limit = PAGE;
let opener: HTMLElement | null = null;
let layout = 'stages';
let lastCount = '';
let lastResult: string | null = null;
let resultScroll = 0;
// Stages she has open in the outline. Searching opens every stage with a
// match; clearing the search goes back to the stage she is in.
const openStages = new Set<string>();

// A time is a band, the same bands as the side column's; a value that is
// no band (an old ceiling) narrows nothing.
function setBand(top: number | null) {
  const band = top === null ? null : timeBand(FIT_TIMES, top) as { min: number; max: number } | null;
  filters.minMinutes = band?.min ?? null;
  filters.maxMinutes = band?.max ?? null;
}

const narrowed = () =>
  filters.q.trim() !== '' || filters.status !== 'all' || filters.where !== null || filters.kind !== null
  || filters.stage !== null || filters.maxMinutes !== null;
const changedFromDefault = () => narrowed() || filters.sort !== 'suggested';

// The stage of the task on screen, or of the one we suggest.
const hereStage = () => {
  const id = page.current ?? nextOf(view())?.id ?? null;
  return id ? page.byId.get(id)?.sk.stage ?? null : null;
};

function writeControls() {
  search.value = filters.q;
  for (const name of ['where', 'kind', 'stage'] as const) {
    const sel = selectOf(name);
    if (sel) sel.value = filters[name] ?? '';
  }
  selectOf('maxMinutes')!.value = filters.maxMinutes == null ? '' : String(filters.maxMinutes);
  selectOf('sort')!.value = filters.sort;
  for (const b of all<HTMLButtonElement>('[data-status-btn]', browse)) {
    b.setAttribute('aria-pressed', String(b.dataset.statusBtn === filters.status));
  }
}

// How many tasks each place and type would leave, in its select.
function drawFacets(stateOfItem: (i: Item) => State) {
  for (const key of FACETS) {
    const sel = selectOf(key);
    if (!sel) continue;
    const counts = facetCounts(items, stateOfItem, filters, key) as Map<string, number>;
    for (const o of [...sel.options]) {
      if (o.value) o.textContent = `${o.dataset.label ?? o.value} (${counts.get(o.value) ?? 0})`;
    }
  }
}

const words = (q: string) => q.toLowerCase().split(/\s+/).filter(Boolean);

// The line of the step that matched, words marked, under the task.
function drawSnippet(li: HTMLElement, id: string) {
  const el = one<HTMLElement>('[data-snippet]', li);
  if (!el) return;
  const m = page.byId.get(id)!;
  const head = page.boot.texts?.[id]?.head ?? m.title;
  const r = filters.q.trim()
    ? snippet(m.steps, filters.q, { skip: words(filters.q).filter((w) => (wordStart(w) as RegExp).test(head)) }) as { text: string; marks: [number, number][] } | null
    : null;
  const key = r ? `${filters.q}|${r.text}` : '';
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.hidden = !r;
  el.replaceChildren();
  if (!r) return;
  let at = 0;
  for (const [a, b] of r.marks) {
    el.append(r.text.slice(at, a));
    const mark = document.createElement('mark');
    mark.textContent = r.text.slice(a, b);
    el.append(mark);
    at = b;
  }
  el.append(r.text.slice(at));
}

// Puts every row back in its stage, in plan order, or into the one list
// in the order asked for. Only moves rows when the layout changes.
function place(ordered: Item[]) {
  const key = filters.sort === 'suggested' ? 'stages' : ordered.map((i) => i.id).join(' ');
  if (key === layout) return;
  if (key === 'stages') for (const st of stageLists) for (const id of st.ids) st.el.append(rows.get(id)!);
  else for (const i of ordered) flat.append(rows.get(i.id)!);
  layout = key;
}

const matches = (id: string, p: ReturnType<typeof view>) => {
  const m = page.byId.get(id)!;
  return matchSitting(m.item, stateOf(m, p), filters) as boolean;
};

function runFilter() {
  const p = view();
  // Time and length go by minutes left, as the side column counts them.
  for (const i of items) i.minutes = sittingLeft(page.byId.get(i.id)!.sk, p) as number;
  const stateOfItem = (i: Item) => stateOf(page.byId.get(i.id)!, p);
  const hit = new Map(items.map((i) => [i.id, matches(i.id, p)]));
  const shown = [...hit.values()].filter(Boolean).length;
  const byStage = filters.sort === 'suggested';
  const ordered = sortSittings(items, filters.sort) as Item[];
  place(ordered);
  browse.dataset.layout = byStage ? 'stages' : 'list';
  // Plan positions read as gaps once anything is hidden, so they go.
  browse.toggleAttribute('data-narrowed', narrowed());

  if (byStage) {
    const here = hereStage();
    const states = stateById(p);
    for (const st of stageLists) {
      const found = st.ids.filter((id) => hit.get(id)).length;
      const group = st.el.closest<HTMLElement>('[data-plan-stage]')!;
      group.hidden = narrowed() && found === 0;
      const open = openStages.has(st.id);
      st.el.hidden = !open;
      one('[data-stage-toggle]', group)!.setAttribute('aria-expanded', String(open));
      one<HTMLElement>('[data-plan-here]', group)!.hidden = st.id !== here;
      const done = st.ids.filter((id) => ['done', 'skipped'].includes(states(id) ?? '')).length;
      one('[data-plan-count]', group)!.textContent = narrowed()
        ? `${found} of ${st.ids.length} ${found === 1 ? 'matches' : 'match'}`
        : stopCount(done, st.ids.length) as string;
      for (const id of st.ids) {
        const li = rows.get(id)!;
        li.hidden = !hit.get(id);
        if (!li.hidden && open) drawSnippet(li, id);
      }
    }
  } else {
    let n = 0;
    for (const i of ordered) {
      if (hit.get(i.id)) n += 1;
      const li = rows.get(i.id)!;
      li.hidden = !hit.get(i.id) || n > limit;
      if (!li.hidden) drawSnippet(li, i.id);
    }
  }
  one<HTMLElement>('[data-plan]', browse)!.hidden = !byStage || shown === 0;
  flat.hidden = byStage || shown === 0;

  const count = planCount({ shown, total: items.length, stages: stageLists.length, filtered: narrowed(), shortest: !byStage }) as string;
  if (count !== lastCount) {
    countEl.textContent = count;
    lastCount = count;
  }
  emptyEl.hidden = shown !== 0;
  if (shown === 0) {
    const q = filters.q.trim();
    one('[data-empty-text]', emptyEl)!.textContent = q
      ? `No task matches “${q}”. Try fewer words, or the start of a word.`
      : 'No task matches these choices.';
  }
  // The empty message carries its own way back.
  barClear.hidden = shown === 0 || !changedFromDefault();
  moreBtn.hidden = byStage || shown <= limit;
  drawFacets(stateOfItem);
}

// A search or a choice opens every stage it finds something in; with
// none left, the outline goes back to the stage she is in.
function changed() {
  limit = PAGE;
  openStages.clear();
  if (narrowed()) {
    const p = view();
    for (const st of stageLists) if (st.ids.some((id) => matches(id, p))) openStages.add(st.id);
  } else {
    const here = hereStage();
    if (here) openStages.add(here);
  }
  runFilter();
}

export const browseIsOpen = () => page.browseOpen;

// The plan's button shows pressed while the plan is the view; the plan's
// own "Back to my task" is the one way back named as such.
function markPlanButtons() {
  for (const b of all<HTMLElement>('[data-plan-toggle]')) b.setAttribute('aria-pressed', String(page.browseOpen));
}

function showBrowse() {
  page.browseOpen = true;
  markPlanButtons();
  browse.hidden = false;
  page.root.dataset.mode = 'browse';
  one<HTMLElement>('section.next')!.hidden = true;
  writeControls();
  render();
}

/**
 * Opens the whole plan as it stands by default: at the stage she is in,
 * or at `stage` when a stage of the plan asked for it, or narrowed by
 * `preset` (the side column's "Show all" sets the time).
 */
export function openBrowse(from: HTMLElement | null, stage: string | null = null, preset: Partial<Filters> = {}) {
  filters = { ...DEFAULTS, ...preset };
  setBand(filters.maxMinutes);
  opener = from ?? (document.activeElement as HTMLElement | null);
  unfoldChoices(Object.keys(preset).length > 0);
  changed();
  if (stage) { openStages.clear(); openStages.add(stage); }
  showBrowse();
  const target = stage ? one<HTMLElement>(`[data-stage-toggle="${CSS.escape(stage)}"]`, browse) : heading;
  if (stage) target?.closest('[data-plan-stage]')?.scrollIntoView({ block: 'start' });
  else if (browse.getBoundingClientRect().top < 0) browse.scrollIntoView();
  target?.focus({ preventScroll: true });
}

/** Leaves the plan without moving focus, for something else taking its place. */
export function leaveBrowse() {
  if (page.browseOpen) hideBrowse();
}

function hideBrowse() {
  page.browseOpen = false;
  markPlanButtons();
  browse.hidden = true;
  page.root.dataset.mode = 'sitting';
  one<HTMLElement>('section.next')!.hidden = false;
  render();
}

export function closeBrowse() {
  hideBrowse();
  returnFocus(opener);
}

function backToResults(btn: HTMLElement) {
  opener = btn;
  showBrowse();
  window.scrollTo(0, resultScroll);
  const row = lastResult ? rows.get(lastResult) : null;
  const target = row && !row.hidden ? one<HTMLElement>('.result-open', row) : null;
  if (target && target.getClientRects().length) target.focus({ preventScroll: true });
  else heading.focus({ preventScroll: true });
}

// Where focus falls back to the search box, the box must be in sight.
function focusSearchBox() {
  unfoldChoices(true);
  search.focus();
}

function showMore() {
  const before = limit;
  limit += PAGE;
  runFilter();
  const shown = all<HTMLElement>('[data-row]:not([hidden])', flat);
  const first = shown.slice(before).map((li) => one<HTMLElement>('.result-open:not([hidden])', li)).find(Boolean);
  if (first) first.focus();
  else focusSearchBox();
}

function clearFilters() {
  filters = { ...DEFAULTS };
  writeControls();
  changed();
  heading.focus();
}

function toggleStage(id: string) {
  if (openStages.has(id)) openStages.delete(id);
  else openStages.add(id);
  runFilter();
}

function chooseResult(id: string) {
  lastResult = id;
  resultScroll = window.scrollY;
  hideBrowse();
  openSitting(id, { fromResults: true });
}

// Each task's state in words: "Do this now" moves as she works, and a
// waiting task names what it waits on.
function drawRows() {
  const p = view();
  const states = stateById(p);
  const suggestedId = nextOf(p)?.id ?? null;
  for (const [id, li] of rows) {
    const m = page.byId.get(id)!;
    const st = stateOf(m, p);
    const waits = st === 'waiting' ? (waitingOn(m.sk, states) as string[]).map((w) => page.byId.get(w)?.title ?? w) : [];
    const said = stateWords(st, { suggested: id === suggestedId, anyTime: m.sk.alongside, waitingOn: waits }) as string;
    const time = timeOf(m);
    const key = `${st}|${said}|${time}`;
    if (li.dataset.key === key) continue;
    li.dataset.key = key;
    li.dataset.state = st;
    li.toggleAttribute('data-now', id === suggestedId);
    for (const el of all<HTMLElement>('[data-row-min]', li)) el.textContent = time;
    one<HTMLElement>('.result-open', li)!.hidden = st === 'waiting';
    one<HTMLElement>('.result-waiting', li)!.hidden = st !== 'waiting';
    if (st === 'waiting') {
      one('[data-wait-label]', li)!.textContent = said;
      const note = one<HTMLElement>('[data-wait-note]', li)!;
      note.textContent = waitSentence(waits, note.dataset.note) as string;
    } else one('[data-state-label]', li)!.textContent = said;
  }
  if (page.browseOpen) runFilter();
}

// Up and down move through the tasks in view; from the search box, down
// goes to the first one. Enter opens a task, as any button does.
function arrows(e: KeyboardEvent) {
  if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
  const t = e.target as HTMLElement;
  const open = all<HTMLElement>('.result-open', browse).filter((b) => b.getClientRects().length > 0);
  if (t === search) {
    if (e.key === 'ArrowDown' && open[0]) { e.preventDefault(); open[0].focus(); }
    return;
  }
  const at = open.indexOf(t);
  if (at === -1) return;
  e.preventDefault();
  if (e.key === 'ArrowDown') (open[at + 1] ?? open[at]).focus();
  else if (open[at - 1]) open[at - 1].focus();
  else focusSearchBox();
}

// On a phone the choices fold under one button; at any width they open
// for a search asked for from the keyboard.
function unfoldChoices(open: boolean) {
  const facets = one<HTMLElement>('[data-facets]', browse)!;
  facets.toggleAttribute('data-open', open);
  one('[data-find-btn]', browse)!.setAttribute('aria-expanded', String(open));
}

export function focusSearch() {
  if (!page.browseOpen) openBrowse(null);
  focusSearchBox();
  search.select();
}

export function initBrowse() {
  browse = one<HTMLElement>('[data-browse]')!;
  heading = one<HTMLElement>('#h-browse', browse)!;
  search = one<HTMLInputElement>('[data-f="q"]', browse)!;
  flat = one<HTMLElement>('[data-flat]', browse)!;
  countEl = one<HTMLElement>('[data-browse-count]', browse)!;
  emptyEl = one<HTMLElement>('[data-empty]', browse)!;
  moreBtn = one<HTMLButtonElement>('[data-more]', browse)!;
  barClear = one<HTMLButtonElement>('.browse-bar [data-clear]', browse)!;
  rows = new Map(all<HTMLElement>('[data-row]', browse).map((li) => [li.dataset.row ?? '', li]));
  items = page.meta.map((m) => m.item);
  stageLists = page.skeleton.stages
    .map((st) => ({ id: st.id, el: one<HTMLElement>(`[data-stage-rows="${CSS.escape(st.id)}"]`, browse)!, ids: stageTasks(st) as string[] }))
    .filter((st) => st.el);
  onRender(drawRows);

  document.addEventListener('change', (e) => {
    const el = e.target as HTMLElement;
    if (!(el instanceof HTMLSelectElement) || !el.dataset.f || !browse.contains(el)) return;
    const v = el.value;
    if (el.dataset.f === 'where' || el.dataset.f === 'kind' || el.dataset.f === 'stage') filters[el.dataset.f] = v || null;
    else if (el.dataset.f === 'maxMinutes') setBand(v ? Number(v) : null);
    else if (el.dataset.f === 'sort') filters.sort = v === 'shortest' ? 'shortest' : 'suggested';
    writeControls();
    changed();
  });

  search.addEventListener('input', () => {
    filters.q = search.value;
    changed();
  });

  browse.addEventListener('keydown', arrows);

  document.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!btn) return;
    const d = btn.dataset;
    if (d.openResult) chooseResult(d.openResult);
    else if (d.open) openSitting(d.open);
    else if (d.planToggle !== undefined && page.browseOpen) closeBrowse();
    else if (d.browseOpen !== undefined) openBrowse(btn);
    else if (d.browseStage) openBrowse(btn, d.browseStage);
    else if (d.stageToggle) toggleStage(d.stageToggle);
    else if (d.findBtn !== undefined) unfoldChoices(btn.getAttribute('aria-expanded') !== 'true');
    else if (d.browseClose !== undefined) closeBrowse();
    else if (d.back !== undefined) backToResults(btn);
    else if (d.statusBtn) {
      filters.status = d.statusBtn as Status;
      writeControls();
      changed();
    }
    else if (d.clear !== undefined) clearFilters();
    else if (d.more !== undefined) showMore();
  });
}
