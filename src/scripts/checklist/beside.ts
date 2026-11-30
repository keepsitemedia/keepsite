// The beside column: how long she has, the short queue, what runs
// alongside, and the reference docked next to the sitting on a desk.
import { upNext, fitSitting, queueRows, alsoOpen, nextQueued } from '../../../netlify/functions/lib/checklist/order.mjs';
import { sittingLeft, minutesLabel } from '../../../netlify/functions/lib/checklist/estimate.mjs';
import { fitLine, placePhrase } from '../../../netlify/functions/lib/checklist/plan.mjs';
import { wordStart } from '../../../netlify/functions/lib/checklist/filter.mjs';
import { page, one, all, onRender, render, view, stateOf, stateById, returnFocus, type Meta } from './state';
import { openSitting } from './sitting';
import { recall, remember } from './memory';
import { leaveBrowse } from './browse';

// The width from which the beside column stands on its own, at half a
// screen and up, and the desk, where Up next has room for more rows; both
// match the breakpoints in checklist.css.
const halfUp = matchMedia('(min-width: 42.5em)');
const deskUp = matchMedia('(min-width: 73.75em)');

const left = (m: Meta) => sittingLeft(m.sk, view()) as number;

// A run-sheet row: what, where, and how long, in a column of its own.
function runRow(m: Meta) {
  const li = document.createElement('li');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'run-row';
  btn.dataset.open = m.id;
  const title = document.createElement('span');
  title.className = 'run-title';
  title.textContent = m.title;
  const min = document.createElement('span');
  min.className = 'run-min';
  min.textContent = minutesLabel(left(m)) as string;
  btn.append(title, min);
  if (m.where) {
    const where = document.createElement('span');
    where.className = 'run-where';
    where.textContent = placePhrase(m.where) as string;
    btn.append(where);
  }
  li.append(btn);
  return li;
}

function fill(list: HTMLElement, ids: string[]) {
  const key = ids.map((id) => `${id}:${left(page.byId.get(id)!)}`).join(' ');
  if (list.dataset.key === key) return;
  list.dataset.key = key;
  list.replaceChildren(...ids.map((id) => runRow(page.byId.get(id)!)));
}

let fitAnswer: HTMLElement;
let fitFor: string | null = null;

function drawBeside() {
  const p = view();
  const states = stateById(p);
  const queue = upNext(page.order, page.current, states, queueRows(deskUp.matches)) as string[];
  fill(one<HTMLElement>('[data-queue]')!, queue);
  one<HTMLElement>('[data-others]')!.hidden = queue.length === 0;

  // Alongside work she might forget while the main line has her attention.
  const isAlongside = (id: string) => page.byId.get(id)?.sk.alongside === true;
  const along = alsoOpen(page.order, page.current, states, isAlongside, queue) as string[];
  fill(one<HTMLElement>('[data-also-list]')!, along);
  one<HTMLElement>('[data-also]')!.hidden = along.length === 0;

  // Beside the sitting, Up next's first row already names the foot's Next;
  // the stylesheet drops the repeat wherever that row is in view.
  const go = one<HTMLElement>('[data-go="next"]');
  go?.toggleAttribute('data-queued', nextQueued(go.hidden ? null : go.dataset.target ?? null, queue));

  // With nothing open there is nothing to fit into her time.
  const open = page.meta.some((m) => stateOf(m, p) === 'open');
  one<HTMLElement>('.fit')!.hidden = !open;
  one<HTMLElement>('[data-nothing]')!.hidden = open;

  // A choice made for one sitting stops being pressed once she moves on.
  if (fitFor !== null && fitFor !== page.current) {
    fitFor = null;
    fitAnswer.replaceChildren();
    for (const b of all<HTMLButtonElement>('[data-fit]')) b.setAttribute('aria-pressed', 'false');
  }
}

function chooseMinutes(btn: HTMLButtonElement) {
  const have = Number(btn.dataset.fit);
  const p = view();
  const r = fitSitting(page.order, stateById(p), (id: string) => left(page.byId.get(id)!), have) as { id: string; fits: boolean } | null;
  for (const b of all<HTMLButtonElement>('[data-fit]')) b.setAttribute('aria-pressed', String(b === btn));
  fitAnswer.replaceChildren();
  if (!r) {
    fitAnswer.textContent = 'Nothing is open just now.';
    fitFor = page.current;
    return;
  }
  const m = page.byId.get(r.id)!;
  if (r.fits) {
    openSitting(r.id, { focus: false });
    fitFor = page.current;
    fitAnswer.textContent = fitLine(left(m), have) as string;
    return;
  }
  fitFor = page.current;
  fitAnswer.append(`No task left fits in ${minutesLabel(have)}. The shortest is “${m.title}”, ${minutesLabel(left(m))}. `);
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'link-btn';
  open.dataset.open = r.id;
  open.textContent = 'Open that task';
  fitAnswer.append(open);
}

// The dock ---------------------------------------------------------------

type Panel = 'reference' | 'habits';
let dock: HTMLElement | null;
let docked: Panel | null = null;
let filterBox: HTMLInputElement | null;
let dockOpener: HTMLElement | null = null;

const PANELS: Panel[] = ['reference', 'habits'];
// Only the two names it can be: a stored value goes into a selector.
const isPanel = (v: unknown): v is Panel => PANELS.includes(v as Panel);
const panelOf = (which: Panel) => one<HTMLDetailsElement>(`[data-panel="${which}"]`);
const TITLES: Record<Panel, string> = { reference: 'Reference', habits: 'Ongoing habits' };

export const dockIsOpen = () => docked !== null && halfUp.matches;

export function openDock(which: Panel | null, from: HTMLElement | null = null) {
  const saved = stored();
  const want = which ?? (saved.panel && panelOf(saved.panel) ? saved.panel : panelOf('reference') ? 'reference' : 'habits');
  const panel = panelOf(want);
  if (!panel) return;
  if (!halfUp.matches) {
    // No room beside the sitting: open it where it sits, below.
    panel.open = true;
    panel.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    one<HTMLElement>('summary', panel)?.focus({ preventScroll: true });
    return;
  }
  dockOpener = from ?? dockOpener ?? (document.activeElement as HTMLElement | null);
  // Browse takes the dock's column; the sitting comes back beside it.
  leaveBrowse();
  docked = want;
  page.root.dataset.dock = want;
  dock?.setAttribute('aria-label', TITLES[want]);
  // Each panel starts at its head, not wherever the last one was left.
  one<HTMLElement>('[data-beside]')!.scrollTop = 0;
  if (saved.wide) page.root.dataset.dockSize = 'wide';
  panel.open = true;
  for (const b of all<HTMLButtonElement>('[data-dock-tab]')) b.setAttribute('aria-pressed', String(b.dataset.dockTab === want));
  const wideBtn = one<HTMLElement>('[data-dock-wide]');
  wideBtn?.setAttribute('aria-pressed', String(page.root.dataset.dockSize === 'wide'));
  if (wideBtn) wideBtn.textContent = page.root.dataset.dockSize === 'wide' ? 'Make narrower' : 'Make wider';
  remember('dock', { ...saved, panel: want });
  filterDock();
  filterBox?.focus();
}

export function closeDock() {
  if (!docked) return;
  docked = null;
  delete page.root.dataset.dock;
  delete page.root.dataset.dockSize;
  returnFocus(dockOpener);
  dockOpener = null;
}

function toggleWide(btn: HTMLButtonElement) {
  const wide = page.root.dataset.dockSize !== 'wide';
  if (wide) page.root.dataset.dockSize = 'wide';
  else delete page.root.dataset.dockSize;
  btn.setAttribute('aria-pressed', String(wide));
  btn.textContent = wide ? 'Make narrower' : 'Make wider';
  remember('dock', { ...stored(), wide });
}

// What this device remembers of the dock, kept only if it still makes sense.
function stored(): { panel?: Panel; wide?: boolean } {
  const raw = recall<{ panel?: unknown; wide?: unknown }>('dock');
  if (!raw || typeof raw !== 'object') return {};
  return { ...(isPanel(raw.panel) ? { panel: raw.panel } : {}), ...(raw.wide === true ? { wide: true } : {}) };
}

// A title in the Jump to list: bring that entry to the top of the column,
// just under the dock's sticky head, and put focus on its title.
function jump(id: string) {
  const entry = document.getElementById(id);
  const column = one<HTMLElement>('[data-beside]');
  const head = one<HTMLElement>('.dock-head');
  if (!entry || !column) return;
  const title = one<HTMLElement>('h3', entry) ?? entry;
  // Where the head will sit once stuck: at the column's top.
  const under = column.getBoundingClientRect().top + (head?.offsetHeight ?? 0);
  column.scrollTop += title.getBoundingClientRect().top - under - 16;
  title.focus({ preventScroll: true });
}

// The filter hides what does not match, down to a table row or a list
// item, and marks the words where the browser can mark text in place.
const ROWS = '.md tbody tr, .md > ul > li, .md > ol > li, .md > p, .md > h4, .md > dl > *';
const HL = 'ref-match';

function filterDock() {
  if (!dock || !docked) return;
  const panel = panelOf(docked);
  if (!panel) return;
  const ws = (filterBox?.value ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  // Words match where a word starts, as browse matches them.
  const res = ws.map((w) => wordStart(w) as RegExp);
  const hits = (el: Element) => { const t = el.textContent ?? ''; return res.every((re) => { re.lastIndex = 0; return re.test(t); }); };
  let shown = 0;
  const items = all<HTMLElement>('[data-panel-item]', panel);
  for (const item of items) {
    const rows = all<HTMLElement>(ROWS, item);
    if (!ws.length || hits(one('h3', item)!)) {
      for (const r of rows) r.hidden = false;
      item.hidden = false;
    } else {
      let any = false;
      for (const r of rows) { const h = hits(r); r.hidden = !h; any ||= h; }
      item.hidden = !any;
    }
    if (!item.hidden) shown += 1;
  }
  for (const a of all<HTMLElement>(`[data-jump="${docked}"] [data-jump-to]`)) {
    a.parentElement!.hidden = document.getElementById(a.dataset.jumpTo ?? '')?.hidden ?? false;
  }
  const count = one<HTMLElement>('[data-dock-count]')!;
  const q = filterBox?.value.trim() ?? '';
  count.textContent = !ws.length ? ''
    : shown === 0 ? `Nothing in ${TITLES[docked]} has “${q}”. Try one word, or clear the search.`
    : `${shown} of ${items.length} ${items.length === 1 ? 'entry' : 'entries'}`;
  mark(panel, ws);
}

function mark(panel: HTMLElement, ws: string[]) {
  const hl = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
  const Hl = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  if (!hl || !Hl) return;
  if (!ws.length) { hl.delete(HL); return; }
  const ranges: Range[] = [];
  const walk = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n && ranges.length < 500; n = walk.nextNode()) {
    if ((n.parentElement as HTMLElement | null)?.closest('[hidden], summary')) continue;
    const t = n.textContent ?? '';
    for (const w of ws) {
      for (const m of t.matchAll(wordStart(w) as RegExp)) {
        const r = new Range();
        r.setStart(n, m.index ?? 0);
        r.setEnd(n, (m.index ?? 0) + m[0].length);
        ranges.push(r);
      }
    }
  }
  hl.set(HL, new Hl(...ranges));
}

export function initBeside() {
  fitAnswer = one<HTMLElement>('[data-fit-answer]')!;
  dock = one<HTMLElement>('[data-dock]');
  filterBox = one<HTMLInputElement>('[data-dock-filter]');
  onRender(drawBeside);

  // Beside the task the queue is always open under its own heading; on a
  // phone it folds back into "Not this task today?".
  const queue = one<HTMLDetailsElement>('[data-others]')!;
  const fold = () => {
    queue.open = halfUp.matches;
    if (!halfUp.matches && docked) closeDock();
  };
  fold();
  halfUp.addEventListener('change', fold);
  // Up next grows or shrinks across the desk line, and Also open with it.
  deskUp.addEventListener('change', render);

  filterBox?.addEventListener('input', filterDock);

  document.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!btn) return;
    const d = btn.dataset;
    if (d.fit) chooseMinutes(btn);
    else if (d.dockOpen === 'reference' || d.dockOpen === 'habits') openDock(d.dockOpen, btn);
    else if (d.dockTab === 'reference' || d.dockTab === 'habits') openDock(d.dockTab);
    else if (d.dockWide !== undefined) toggleWide(btn);
    else if (d.dockClose !== undefined) closeDock();
  });
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('[data-jump-to]');
    if (!a) return;
    e.preventDefault();
    jump(a.dataset.jumpTo ?? '');
  });
}
