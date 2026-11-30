// The plan's words and marks: each stage's state, count and "You are
// here", the summary of the stage she is in, the overall figures behind
// their fold, and the two folds themselves (Overall progress, and the
// tools where they fold below the desk).
import { stageLeft, overallLeft, todayCount, totalLabel, leftLabel } from '../../../netlify/functions/lib/checklist/estimate.mjs';
import { overallLine, stopCount, stageNow } from '../../../netlify/functions/lib/checklist/plan.mjs';
import { page, one, onRender, view } from './state';
import { recallDevice, rememberDevice } from './memory';

// The rail shows its tools; narrower they fold behind their button.
// Matches the desk breakpoint in checklist.css.
const desk = matchMedia('(min-width: 73.75em)');

function drawRoad() {
  const p = view();
  const { summary } = page;
  const done = summary.stages.reduce((n, r) => n + r.doneSittings, 0);
  const total = summary.stages.reduce((n, r) => n + r.totalSittings, 0);
  one('[data-count]')!.textContent = overallLine(done, total) as string;
  one('[data-total]')!.textContent = totalLabel(overallLeft(page.skeleton, p));

  // From the server's progress: a tick still in flight has no time yet.
  const today = todayCount(page.progress, new Date()) as number;
  const todayEl = one<HTMLElement>('[data-today]')!;
  todayEl.hidden = today === 0;
  todayEl.textContent = `You have ticked ${today} ${today === 1 ? 'step' : 'steps'} today.`;

  // "You are here" is the stage of the task on screen.
  const here = page.current ? page.byId.get(page.current)?.sk.stage ?? null : null;
  let hereSummary = '';
  let nowLine = '';
  for (const [i, st] of page.skeleton.stages.entries()) {
    const li = one<HTMLElement>(`[data-stop="${CSS.escape(st.id)}"]`);
    const row = summary.stages.find((r) => r.id === st.id) ?? summary.stages[i];
    if (!li || !row) continue;
    const isHere = st.id === here;
    li.dataset.state = row.doneSittings === row.totalSittings ? 'done'
      : isHere ? 'here'
      : row.doneSittings > 0 ? 'begun' : 'ahead';
    one('[data-stop-count]', li)!.textContent = stopCount(row.doneSittings, row.totalSittings) as string;
    one<HTMLElement>('[data-stop-here]', li)!.hidden = !isHere;
    const leftEl = one<HTMLElement>('[data-stop-left]', li)!;
    const left = isHere ? leftLabel(stageLeft(st, p)) : 'Done';
    leftEl.hidden = left === 'Done';
    leftEl.textContent = left === 'Done' ? '' : `, ${left}`;
    const btn = one<HTMLElement>('.stop-btn', li)!;
    if (isHere) {
      btn.setAttribute('aria-current', 'step');
      hereSummary = one('.stop-summary', li)?.textContent ?? '';
      nowLine = stageNow({ stage: i + 1, stages: page.skeleton.stages.length, title: one('.stop-name', li)?.textContent ?? '', done: row.doneSittings, total: row.totalSittings }) as string;
    } else btn.removeAttribute('aria-current');
  }
  const nowEl = one<HTMLElement>('[data-stage-now]')!;
  nowEl.textContent = nowLine;
  nowEl.hidden = nowLine === '';
  const sumEl = one<HTMLElement>('[data-stage-summary]')!;
  sumEl.textContent = hereSummary;
  sumEl.hidden = hereSummary === '';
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
