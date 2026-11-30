// The beside column: how long she has, the short queue, what runs
// alongside, and the reference docked next to the sitting on a desk.
import { upNext, fitSitting } from '../../../netlify/functions/lib/checklist/order.mjs';
import { sittingLeft } from '../../../netlify/functions/lib/checklist/estimate.mjs';
import { page, one, all, onRender, view, stateOf, stateById, type Meta } from './state';
import { openSitting } from './sitting';
import { recall, remember } from './memory';

const QUEUE = 5;
// The width at which the beside column stands on its own; matches the
// three-column breakpoint in checklist.css.
const desk = matchMedia('(min-width: 73.75em)');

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
  min.textContent = `${left(m)} min`;
  btn.append(title, min);
  if (m.where) {
    const where = document.createElement('span');
    where.className = 'run-where';
    where.textContent = m.where;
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
  const queue = upNext(page.order, page.current, states, QUEUE) as string[];
  fill(one<HTMLElement>('[data-queue]')!, queue);
  one<HTMLElement>('[data-others]')!.hidden = queue.length === 0;

  // Alongside work she might forget while the main line has her attention.
  const along = page.meta.filter((m) => m.sk.alongside && m.id !== page.current && stateOf(m, p) === 'open' && !queue.includes(m.id));
  fill(one<HTMLElement>('[data-also-list]')!, along.map((m) => m.id));
  one<HTMLElement>('[data-also]')!.hidden = along.length === 0;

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
    fitAnswer.textContent = `${m.title} fits: ${left(m)} min.`;
    return;
  }
  fitFor = page.current;
  fitAnswer.append(`Nothing open fits in ${have} minutes. The shortest is ${m.title}, ${left(m)} min. `);
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'link-btn';
  open.dataset.open = r.id;
  open.textContent = 'Open it';
  fitAnswer.append(open);
}

// The dock ---------------------------------------------------------------

type Panel = 'reference' | 'habits';
let dock: HTMLElement | null;
let docked: Panel | null = null;
let filterBox: HTMLInputElement | null;
let dockOpener: HTMLElement | null = null;

const panelOf = (which: Panel) => one<HTMLDetailsElement>(`[data-panel="${which}"]`);

export const dockIsOpen = () => docked !== null && desk.matches;

export function openDock(which: Panel | null, from: HTMLElement | null = null) {
  const saved = recall<{ panel?: Panel; wide?: boolean }>('dock') ?? {};
  const want = which ?? (saved.panel && panelOf(saved.panel) ? saved.panel : panelOf('reference') ? 'reference' : 'habits');
  const panel = panelOf(want);
  if (!panel) return;
  if (!desk.matches) {
    // No room beside the sitting: open it where it sits, below.
    panel.open = true;
    panel.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    one<HTMLElement>('summary', panel)?.focus({ preventScroll: true });
    return;
  }
  dockOpener = from ?? dockOpener ?? (document.activeElement as HTMLElement | null);
  docked = want;
  page.root.dataset.dock = want;
  if (saved.wide) page.root.dataset.dockSize = 'wide';
  panel.open = true;
  for (const b of all<HTMLButtonElement>('[data-dock-tab]')) b.setAttribute('aria-pressed', String(b.dataset.dockTab === want));
  const wideBtn = one<HTMLElement>('[data-dock-wide]');
  wideBtn?.setAttribute('aria-pressed', String(page.root.dataset.dockSize === 'wide'));
  if (wideBtn) wideBtn.textContent = page.root.dataset.dockSize === 'wide' ? 'Narrow' : 'Widen';
  remember('dock', { ...saved, panel: want });
  filterDock();
  filterBox?.focus();
}

export function closeDock() {
  if (!docked) return;
  docked = null;
  delete page.root.dataset.dock;
  delete page.root.dataset.dockSize;
  if (dockOpener?.isConnected && dockOpener.getClientRects().length) dockOpener.focus();
  dockOpener = null;
}

function toggleWide(btn: HTMLButtonElement) {
  const wide = page.root.dataset.dockSize !== 'wide';
  if (wide) page.root.dataset.dockSize = 'wide';
  else delete page.root.dataset.dockSize;
  btn.setAttribute('aria-pressed', String(wide));
  btn.textContent = wide ? 'Narrow' : 'Widen';
  const saved = recall<{ panel?: Panel; wide?: boolean }>('dock') ?? {};
  remember('dock', { ...saved, wide });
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
  const hits = (el: Element) => { const t = (el.textContent ?? '').toLowerCase(); return ws.every((w) => t.includes(w)); };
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
  const count = one<HTMLElement>('[data-dock-count]')!;
  count.textContent = !ws.length ? '' : shown === 0 ? 'Nothing matches.' : `${shown} of ${items.length} ${items.length === 1 ? 'entry' : 'entries'}`;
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
    const t = (n.textContent ?? '').toLowerCase();
    for (const w of ws) {
      for (let i = t.indexOf(w); i !== -1; i = t.indexOf(w, i + w.length)) {
        const r = new Range();
        r.setStart(n, i);
        r.setEnd(n, i + w.length);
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

  // On a desk the queue is always open under its own heading; narrower,
  // it folds back into "Not this one today".
  const queue = one<HTMLDetailsElement>('[data-others]')!;
  const fold = () => {
    queue.open = desk.matches;
    if (!desk.matches && docked) closeDock();
  };
  fold();
  desk.addEventListener('change', fold);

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
}
