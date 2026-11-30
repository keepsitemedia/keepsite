// Browse: the one way to see many sittings at once, closed until she asks.
// Rows are rendered once on the server; filtering only toggles hidden.
import { matchSitting, sortSittings, facetCounts, wordStart } from '../../../netlify/functions/lib/checklist/filter.mjs';
import { snippet } from '../../../netlify/functions/lib/checklist/snippet.mjs';
import { page, one, all, render, onRender, view, stateOf, returnFocus, type Item, type State } from './state';
import { recall, remember } from './memory';
import { openSitting } from './sitting';

type Status = 'todo' | 'done' | 'all';
type Sort = 'suggested' | 'shortest';
type Filters = {
  q: string; status: Status; where: string | null; kind: string | null;
  stage: string | null; maxMinutes: number | null; sort: Sort;
};
const PAGE = 10;
const DEFAULTS: Filters = { q: '', status: 'todo', where: null, kind: null, stage: null, maxMinutes: null, sort: 'suggested' };
const STATE_LABEL: Record<State, string> = { open: '', done: 'Done', skipped: 'Skipped', waiting: 'Waiting' };
const FACETS = ['where', 'kind'] as const;

let browse: HTMLElement;
let search: HTMLInputElement;
let results: HTMLElement;
let countEl: HTMLElement;
let emptyEl: HTMLElement;
let moreBtn: HTMLButtonElement;
let barClear: HTMLButtonElement;
let rows: Map<string, HTMLElement>;
let items: Item[];

const selectOf = (name: string) => one<HTMLSelectElement>(`select[data-f="${name}"]`, browse);

// Stored values that no longer exist in the content fall back to Any.
const option = (name: string, v: unknown) => {
  const sel = selectOf(name);
  return typeof v === 'string' && v !== '' && sel && [...sel.options].some((o) => o.value === v) ? v : null;
};
function loadFilters(): Filters {
  const raw = recall<Record<string, unknown>>('filters');
  const f = { ...DEFAULTS };
  if (!raw || typeof raw !== 'object') return f;
  if (typeof raw.q === 'string') f.q = raw.q;
  if (raw.status === 'todo' || raw.status === 'done' || raw.status === 'all') f.status = raw.status;
  f.where = option('where', raw.where);
  f.kind = option('kind', raw.kind);
  f.stage = option('stage', raw.stage);
  if (raw.maxMinutes === 15 || raw.maxMinutes === 30) f.maxMinutes = raw.maxMinutes;
  if (raw.sort === 'shortest') f.sort = 'shortest';
  return f;
}
const saveFilters = () => remember('filters', filters);

let filters: Filters;
let limit = PAGE;
let opener: HTMLElement | null = null;
let domOrder = '';
let lastCount = -1;
let lastResult: string | null = null;
let resultScroll = 0;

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
  for (const b of all<HTMLButtonElement>('[data-facet]', browse)) {
    const chosen = filters[b.dataset.facet as 'where' | 'kind'] ?? '';
    b.setAttribute('aria-pressed', String((b.dataset.value ?? '') === chosen));
  }
}

// How many each Where and Kind would leave, on the list and in the select.
function drawFacets(stateOfItem: (i: Item) => State) {
  for (const key of FACETS) {
    const counts = facetCounts(items, stateOfItem, filters, key) as Map<string, number>;
    for (const b of all<HTMLButtonElement>(`[data-facet="${key}"]`, browse)) {
      const v = b.dataset.value ?? '';
      if (!v) continue;
      const n = counts.get(v) ?? 0;
      one('[data-facet-n]', b)!.textContent = String(n);
      b.classList.toggle('is-empty', n === 0);
    }
    const sel = selectOf(key);
    if (!sel) continue;
    for (const o of [...sel.options]) {
      if (o.value) o.textContent = `${o.dataset.label ?? o.value} (${counts.get(o.value) ?? 0})`;
    }
  }
}

const words = (q: string) => q.toLowerCase().split(/\s+/).filter(Boolean);

// The line of the step that matched, words marked, under the result.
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

function runFilter() {
  const p = view();
  const stateOfItem = (i: Item) => stateOf(page.byId.get(i.id)!, p);
  const ordered = sortSittings(items, filters.sort) as Item[];
  const key = ordered.map((i) => i.id).join(' ');
  if (key !== domOrder) {
    for (const i of ordered) results.append(rows.get(i.id)!);
    domOrder = key;
  }
  let n = 0;
  for (const i of ordered) {
    const hit = matchSitting(i, stateOfItem(i), filters);
    if (hit) n += 1;
    const hide = !hit || n > limit;
    const li = rows.get(i.id)!;
    if (li.hidden !== hide) li.hidden = hide;
    if (!hide) drawSnippet(li, i.id);
  }
  if (n !== lastCount) {
    countEl.textContent = `${n} ${n === 1 ? 'piece' : 'pieces'}`;
    lastCount = n;
  }
  results.hidden = n === 0;
  emptyEl.hidden = n !== 0;
  if (n === 0) {
    const q = filters.q.trim();
    one('[data-empty-text]', emptyEl)!.textContent = q
      ? `Nothing matches “${q}”. Try fewer words, or the start of a word.`
      : 'Nothing matches these filters.';
  }
  // The empty message carries its own Clear filters.
  barClear.hidden = n === 0;
  moreBtn.hidden = n <= limit;
  drawFacets(stateOfItem);
}

function changed() {
  limit = PAGE;
  saveFilters();
  runFilter();
}

export const browseIsOpen = () => page.browseOpen;

function showBrowse() {
  page.browseOpen = true;
  browse.hidden = false;
  page.root.dataset.mode = 'browse';
  one<HTMLElement>('section.next')!.hidden = true;
  writeControls();
  render();
}

export function openBrowse(from: HTMLElement | null, preset?: Partial<Filters>) {
  if (preset) {
    filters = { ...DEFAULTS, sort: filters.sort, ...preset };
    limit = PAGE;
    saveFilters();
  }
  opener = from ?? (document.activeElement as HTMLElement | null);
  showBrowse();
  // On a narrow window browse opens below the road; bring it into view.
  if (browse.getBoundingClientRect().top < 0) browse.scrollIntoView();
  search.focus();
}

/** Leaves browse without moving focus, for something else taking its place. */
export function leaveBrowse() {
  if (page.browseOpen) hideBrowse();
}

function hideBrowse() {
  page.browseOpen = false;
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
  else search.focus({ preventScroll: true });
}

function showMore() {
  const before = limit;
  limit += PAGE;
  runFilter();
  const shown = all<HTMLElement>('[data-row]:not([hidden])', results);
  const first = shown.slice(before).map((li) => one<HTMLElement>('.result-open:not([hidden])', li)).find(Boolean);
  (first ?? search).focus();
}

function clearFilters() {
  filters = { ...DEFAULTS, sort: filters.sort };
  writeControls();
  changed();
  search.focus();
}

function chooseResult(id: string) {
  lastResult = id;
  resultScroll = window.scrollY;
  hideBrowse();
  openSitting(id, { fromResults: true });
}

function drawRows() {
  const p = view();
  for (const [id, li] of rows) {
    const st = stateOf(page.byId.get(id)!, p);
    if (li.dataset.state === st) continue;
    li.dataset.state = st;
    one<HTMLElement>('.result-open', li)!.hidden = st === 'waiting';
    one<HTMLElement>('.result-waiting', li)!.hidden = st !== 'waiting';
    one('[data-state-label]', li)!.textContent = STATE_LABEL[st];
  }
  if (page.browseOpen) runFilter();
}

// Up and down move through the results; from the search box, down goes
// to the first one. Enter opens a result, as any button does.
function arrows(e: KeyboardEvent) {
  if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
  const t = e.target as HTMLElement;
  const open = all<HTMLElement>('[data-row]:not([hidden]) .result-open:not([hidden])', results);
  if (t === search) {
    if (e.key === 'ArrowDown' && open[0]) { e.preventDefault(); open[0].focus(); }
    return;
  }
  const at = open.indexOf(t);
  if (at === -1) return;
  e.preventDefault();
  if (e.key === 'ArrowDown') (open[at + 1] ?? open[at]).focus();
  else (open[at - 1] ?? search).focus();
}

export function focusSearch() {
  if (!page.browseOpen) openBrowse(null);
  else search.focus();
  search.select();
}

export function initBrowse() {
  browse = one<HTMLElement>('[data-browse]')!;
  search = one<HTMLInputElement>('[data-f="q"]', browse)!;
  results = one<HTMLElement>('[data-results]', browse)!;
  countEl = one<HTMLElement>('[data-browse-count]', browse)!;
  emptyEl = one<HTMLElement>('[data-empty]', browse)!;
  moreBtn = one<HTMLButtonElement>('[data-more]', browse)!;
  barClear = one<HTMLButtonElement>('.browse-bar [data-clear]', browse)!;
  rows = new Map(all<HTMLElement>('[data-row]', results).map((li) => [li.dataset.row ?? '', li]));
  items = page.meta.map((m) => m.item);
  filters = loadFilters();
  onRender(drawRows);

  document.addEventListener('change', (e) => {
    const el = e.target as HTMLElement;
    if (!(el instanceof HTMLSelectElement) || !el.dataset.f || !browse.contains(el)) return;
    const v = el.value;
    if (el.dataset.f === 'where' || el.dataset.f === 'kind' || el.dataset.f === 'stage') filters[el.dataset.f] = v || null;
    else if (el.dataset.f === 'maxMinutes') filters.maxMinutes = v ? Number(v) : null;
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
    else if (d.browseOpen !== undefined) openBrowse(btn);
    else if (d.browseStage) openBrowse(btn, { stage: d.browseStage, status: 'all' });
    else if (d.browseClose !== undefined) closeBrowse();
    else if (d.back !== undefined) backToResults(btn);
    else if (d.statusBtn) {
      filters.status = d.statusBtn as Status;
      writeControls();
      changed();
    }
    else if (d.facet === 'where' || d.facet === 'kind') {
      filters[d.facet] = d.value || null;
      writeControls();
      changed();
    }
    else if (d.clear !== undefined) clearFilters();
    else if (d.more !== undefined) showMore();
  });
}
