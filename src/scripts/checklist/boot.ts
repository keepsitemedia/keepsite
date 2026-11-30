// Starts the dashboard. The server renders the suggested sitting with the
// right boxes ticked; this picks the sitting to open (a link, then where
// she left off, then the suggestion), wires each part, and draws once.
import { startSitting } from '../../../netlify/functions/lib/checklist/order.mjs';
import { initState, page, render, view, nextOf, stateById, type Boot } from './state';
import { initSaves, tick, skip } from './saves';
import { initSitting, openSitting } from './sitting';
import { initBrowse } from './browse';
import { initRoad } from './road';
import { initBeside } from './beside';
import { initKeys } from './keys';
import { recall } from './memory';

export function start(boot: Boot, dataEl: HTMLElement) {
  initState(boot, dataEl);
  initSaves();
  initRoad();
  initSitting();
  initBrowse();
  initBeside();
  initKeys();

  document.addEventListener('change', (e) => {
    const el = e.target as HTMLElement;
    if (el instanceof HTMLInputElement && el.dataset.step && el.closest('article.sitting')) tick(el);
  });
  document.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button.skip');
    const m = btn ? page.byId.get(btn.closest<HTMLElement>('article.sitting')?.dataset.sitting ?? '') : null;
    if (m) skip(m);
  });

  const p = view();
  const hash = decodeURIComponent(location.hash.slice(1));
  const start = startSitting({
    hash: hash || null,
    remembered: recall<string>('last'),
    suggestedId: nextOf(p)?.id ?? null,
    stateOf: stateById(p),
  }) as { id: string | null; reason: 'link' | 'resume' | 'suggested' };
  // Not the server's choice: open it without taking focus from the page
  // top, so a screen reader starts where it always does.
  if (start.id && start.id !== page.current) openSitting(start.id, { how: start.reason, focus: false });
  else if (start.id) page.how = start.reason;

  // A restored page (back button, or a browser that keeps form state) can
  // show boxes that no longer match what was saved.
  render();
}
