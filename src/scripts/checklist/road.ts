// The road's numbers and marks: the overall count, today's tally, each
// stop's state, count and time left, and the whole list's time at its foot.
import { leftLabel, stageLeft, overallLeft, todayCount, totalLabel } from '../../../netlify/functions/lib/checklist/estimate.mjs';
import { page, one, onRender, view } from './state';

function drawRoad() {
  const p = view();
  const { summary } = page;
  one('[data-count]')!.textContent = `${summary.done} of ${summary.total} done`;

  // From the server's progress: a tick still in flight has no time yet.
  const today = todayCount(page.progress, new Date()) as number;
  const todayEl = one<HTMLElement>('[data-today]')!;
  todayEl.hidden = today === 0;
  todayEl.textContent = `Today: ${today} ${today === 1 ? 'step' : 'steps'}`;

  const here = page.current ? page.byId.get(page.current)?.sk.stage ?? null : null;
  for (const [i, st] of page.skeleton.stages.entries()) {
    const li = one<HTMLElement>(`[data-stop="${CSS.escape(st.id)}"]`);
    const row = summary.stages.find((r) => r.id === st.id) ?? summary.stages[i];
    if (!li || !row) continue;
    li.dataset.state = row.doneSittings === row.totalSittings ? 'done'
      : st.id === here ? 'here'
      : row.doneSittings > 0 ? 'begun' : 'ahead';
    one('[data-stop-count]', li)!.textContent = `${row.doneSittings} of ${row.totalSittings}`;
    one('[data-stop-left]', li)!.textContent = leftLabel(stageLeft(st, p));
    const btn = one<HTMLElement>('.stop-btn', li)!;
    if (st.id === here) btn.setAttribute('aria-current', 'step');
    else btn.removeAttribute('aria-current');
  }
  one('[data-total]')!.textContent = totalLabel(overallLeft(page.skeleton, p));
}

export function initRoad() {
  onRender(drawRoad);
  // "Today" turns over at midnight even on a page left open.
  setInterval(drawRoad, 5 * 60_000);
}
