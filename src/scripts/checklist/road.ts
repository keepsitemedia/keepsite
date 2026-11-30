// The road's words and marks: the stage line at its head, today's tally,
// each stop's state and count, and the whole list behind its fold. Also
// the two folds themselves (Whole list, and More where the tools fold).
import { stageLeft, overallLeft, todayCount, totalLabel, headLine } from '../../../netlify/functions/lib/checklist/estimate.mjs';
import { page, one, onRender, view, nextOf, stateOf } from './state';
import { recallDevice, rememberDevice } from './memory';

// The rail shows its tools; narrower they fold behind More. Matches the
// desk breakpoint in checklist.css.
const desk = matchMedia('(min-width: 73.75em)');

function drawRoad() {
  const p = view();
  const { summary } = page;
  one('[data-count]')!.textContent = `${summary.done} of ${summary.total} steps done`;
  one('[data-total]')!.textContent = totalLabel(overallLeft(page.skeleton, p));

  // From the server's progress: a tick still in flight has no time yet.
  const today = todayCount(page.progress, new Date()) as number;
  const todayEl = one<HTMLElement>('[data-today]')!;
  todayEl.hidden = today === 0;
  todayEl.textContent = `Today: ${today} ${today === 1 ? 'step' : 'steps'}`;

  const here = page.current ? page.byId.get(page.current)?.sk.stage ?? null : null;
  let stage: { title: string; done: number; total: number; minutes: number } | null = null;
  for (const [i, st] of page.skeleton.stages.entries()) {
    const li = one<HTMLElement>(`[data-stop="${CSS.escape(st.id)}"]`);
    const row = summary.stages.find((r) => r.id === st.id) ?? summary.stages[i];
    if (!li || !row) continue;
    li.dataset.state = row.doneSittings === row.totalSittings ? 'done'
      : st.id === here ? 'here'
      : row.doneSittings > 0 ? 'begun' : 'ahead';
    one('[data-stop-count]', li)!.textContent = `${row.doneSittings} of ${row.totalSittings}`;
    const btn = one<HTMLElement>('.stop-btn', li)!;
    if (st.id === here) {
      btn.setAttribute('aria-current', 'step');
      const title = one('.stop-title', li)!.lastChild?.textContent ?? '';
      stage = { title, done: row.doneSittings, total: row.totalSittings, minutes: stageLeft(st, p) as number };
    } else btn.removeAttribute('aria-current');
  }
  // With nothing left open (a link may still show a finished piece), the
  // head says so rather than naming that piece's stage.
  const waiting = page.meta.some((m) => stateOf(m, p) === 'waiting');
  one('[data-stage-line]')!.textContent = headLine(nextOf(p) ? stage : null, waiting) as string;
}

// A button that shows or hides the panel it controls.
function fold(btn: HTMLElement, open: boolean) {
  btn.setAttribute('aria-expanded', String(open));
  const panel = document.getElementById(btn.getAttribute('aria-controls') ?? '');
  if (panel) panel.hidden = !open;
}

let moreBtn: HTMLElement;
let tools: HTMLElement;

export const moreOpen = () => !desk.matches && moreBtn?.getAttribute('aria-expanded') === 'true';

// Focus inside the tools goes back to More, never to the body.
export function closeMore(refocus = false) {
  if (!moreOpen()) return;
  const inside = tools.contains(document.activeElement);
  fold(moreBtn, false);
  if (refocus || inside) moreBtn.focus();
}

export const moreButton = () => moreBtn;

export function initRoad() {
  onRender(drawRoad);
  // "Today" turns over at midnight even on a page left open; a hidden tab
  // waits until she comes back to it.
  setInterval(() => { if (!document.hidden) drawRoad(); }, 5 * 60_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) drawRoad(); });

  const wholeBtn = one<HTMLElement>('[data-whole-btn]')!;
  fold(wholeBtn, recallDevice<boolean>('whole') === true);
  wholeBtn.addEventListener('click', () => {
    const open = wholeBtn.getAttribute('aria-expanded') !== 'true';
    fold(wholeBtn, open);
    rememberDevice('whole', open);
  });

  moreBtn = one<HTMLElement>('[data-more-btn]')!;
  tools = one<HTMLElement>('[data-tools]')!;
  const place = () => {
    // On the rail the tools are always there and the button is not.
    if (desk.matches) { moreBtn.setAttribute('aria-expanded', 'true'); tools.hidden = false; }
    else fold(moreBtn, false);
  };
  place();
  desk.addEventListener('change', place);
  moreBtn.addEventListener('click', () => fold(moreBtn, !moreOpen()));
  // A tool chosen, or a click anywhere else, folds the menu again; Copy a
  // link folds it itself once its "Link copied" has been seen.
  document.addEventListener('click', (e) => {
    if (!moreOpen()) return;
    const t = e.target as HTMLElement;
    if (t.closest('[data-more-btn], [data-copy-link]')) return;
    if (!t.closest('[data-tools]') || t.closest('.tool')) fold(moreBtn, false);
  });
  // Tabbing out of the menu closes it, so it never hangs over the sitting.
  tools.addEventListener('focusout', () => {
    requestAnimationFrame(() => { if (!tools.contains(document.activeElement) && document.activeElement !== moreBtn) closeMore(); });
  });
}
