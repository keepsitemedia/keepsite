// The open sitting: which one it is, its header tally, the step she is on,
// the way to the sittings either side, and the small helps around the
// steps (copy a value, ask about a step, copy a link to the sitting).
import { neighbours } from '../../../netlify/functions/lib/checklist/order.mjs';
import { helpSubject } from '../../../netlify/functions/lib/checklist/help.mjs';
import { roleLabel, taskTime, taskFacts } from '../../../netlify/functions/lib/checklist/plan.mjs';
import { sittingLeft } from '../../../netlify/functions/lib/checklist/estimate.mjs';
import { page, one, all, render, onRender, view, has, stateOf, stateById, nextOf, type Meta } from './state';
import { copyText, say } from './saves';
import { remember, recallDevice, rememberDevice } from './memory';
import { closeMore } from './road';
import { leaveBrowse } from './browse';

let after: HTMLElement;
let doneLine: HTMLElement;
let nextBtn: HTMLButtonElement;
let backBtn: HTMLElement;

// The step she is on, per sitting, once she has moved it herself; until
// then it is the first one not ticked.
const chosenStep = new Map<string, string>();

const stepsOf = (m: Meta) => m.sk.steps.map((s) => s.id);

export function currentStep(m: Meta): string | null {
  const p = view();
  const chosen = chosenStep.get(m.id);
  if (chosen && stepsOf(m).includes(chosen)) return chosen;
  return stepsOf(m).find((id) => !has(p.steps, id)) ?? null;
}

/** A tick on the step she is on moves her to the next one not ticked. */
export function stepDone(id: string) {
  const m = page.sittingOfStep.get(id);
  if (!m || currentStep(m) !== id) return;
  const ids = stepsOf(m);
  const p = view();
  const at = ids.indexOf(id);
  const next = [...ids.slice(at + 1), ...ids.slice(0, at)].find((s) => s !== id && !has(p.steps, s));
  if (next) chosenStep.set(m.id, next);
  else chosenStep.delete(m.id);
}

/** After a save that failed: the box went back, so the step is hers again. */
export function forgetStep(sittingId: string) {
  chosenStep.delete(sittingId);
}

/** The sitting named in the address, or null; a malformed one is no name. */
export function hashId(): string | null {
  try {
    return decodeURIComponent(location.hash.slice(1)) || null;
  } catch {
    return null;
  }
}

const boxOf = (stepId: string) => one<HTMLInputElement>(`input[data-step="${CSS.escape(stepId)}"]`);

/** Moves the step she is on by one, and takes focus to its box. */
export function moveStep(by: 1 | -1) {
  const m = page.current ? page.byId.get(page.current) : null;
  if (!m) return;
  const ids = stepsOf(m);
  const here = currentStep(m);
  const at = here ? ids.indexOf(here) : by > 0 ? -1 : ids.length;
  const to = ids[Math.min(ids.length - 1, Math.max(0, at + by))];
  if (!to) return;
  chosenStep.set(m.id, to);
  render();
  const box = boxOf(to);
  box?.focus({ preventScroll: true });
  box?.closest('li')?.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
}

export function tickCurrent() {
  const m = page.current ? page.byId.get(page.current) : null;
  const here = m ? currentStep(m) : null;
  if (!here || !m) return;
  // Through the box, so the tick takes the same path as a click; focus
  // goes first, so it cannot pull the current step back afterwards.
  const box = boxOf(here);
  box?.focus({ preventScroll: true });
  box?.click();
  const next = currentStep(m);
  if (next && next !== here) boxOf(next)?.focus({ preventScroll: true });
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Opening -------------------------------------------------------------

export function openSitting(id: string, opts: { fromResults?: boolean; focus?: boolean } = {}) {
  const m = page.byId.get(id);
  if (!m || stateOf(m, view()) === 'waiting') return false;
  hideAfter();
  closeHelp();
  backBtn.hidden = !opts.fromResults;
  page.current = id;
  remember('last', id);
  render();
  if (opts.focus !== false) {
    one<HTMLElement>('h3', m.el)?.focus({ preventScroll: true });
    // The sitting starts at its head, not wherever the last one was left.
    const top = m.el.getBoundingClientRect().top;
    if (top < 0) scrollTo({ top: Math.max(0, scrollY + top - 16) });
  }
  return true;
}

export const hideAfter = () => { after.hidden = true; };

// After a sitting finishes or is skipped: say so and offer the next one,
// but leave the sitting where it is until she asks.
export function showAfter(m: Meta, finished: boolean) {
  const n = nextOf(view());
  const next = n && n.id !== m.id ? n : null;
  doneLine.hidden = !finished;
  doneLine.textContent = `Done: ${m.title}.`;
  nextBtn.hidden = !next;
  if (next) {
    nextBtn.textContent = `Next task: ${next.title}, ${timeOf(next)}`;
    nextBtn.dataset.target = next.id;
  }
  after.hidden = !finished && !next;
  after.classList.remove('fade');
  void after.offsetWidth;
  after.classList.add('fade');
  if (finished) say({ kind: 'info', text: doneLine.textContent ?? '' });
}

/** The sitting before or after this one, in suggested order. */
export function goSitting(dir: 'prev' | 'next') {
  const n = neighbours(page.order, page.current, stateById(view())) as { prev: string | null; next: string | null };
  const id = n[dir];
  if (id) openSitting(id);
}

// Drawing -------------------------------------------------------------

const minLeft = (m: Meta) => sittingLeft(m.sk, view()) as number;
/** The one time this task shows: its estimate, or the minutes left once begun. */
export const timeOf = (m: Meta) => taskTime(m.sk.minutes, minLeft(m)) as string;

function drawSitting() {
  const p = view();
  for (const box of page.stepBoxes) box.checked = has(p.steps, box.dataset.step ?? '');
  for (const m of page.meta) {
    const shown = m.id === page.current;
    m.el.hidden = !shown;
    const st = stateOf(m, p);
    const skipBtn = one<HTMLButtonElement>('button.skip', m.el);
    if (skipBtn) skipBtn.textContent = st === 'skipped' ? 'Undo skip' : (skipBtn.dataset.skipLabel ?? 'Skip this task');
    const skipNote = one<HTMLElement>('[data-skip-note]', m.el);
    if (skipNote) skipNote.textContent = (st === 'skipped' ? skipNote.dataset.skippedNote : skipNote.dataset.openNote) ?? '';
    if (!shown) continue;
    const ids = stepsOf(m);
    const ticked = ids.filter((id) => has(p.steps, id)).length;
    one('[data-sitting-done]', m.el)!.textContent = `${ticked} of ${ids.length} ${ids.length === 1 ? 'step' : 'steps'} done`;
    one('[data-task-facts]', m.el)!.textContent = taskFacts({ where: m.where || null, minutes: m.sk.minutes, steps: ids.length, begun: ticked > 0 }) as string;
    one('[data-sitting-left]', m.el)!.textContent = st === 'skipped' ? 'Skipped' : minLeft(m) === 0 ? 'Done' : timeOf(m);
    const here = st === 'skipped' ? null : currentStep(m);
    for (const li of all<HTMLElement>('[data-step-li]', m.el)) {
      if (li.dataset.stepLi === here) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
    }
  }

  // Why this task is on screen; and, when she chose it, the way back.
  const suggestedId = nextOf(p)?.id ?? null;
  const shown = page.current ? page.byId.get(page.current) ?? null : null;
  one<HTMLElement>('.role-row')!.hidden = !shown;
  if (shown) one('[data-role]')!.textContent = roleLabel(stateOf(shown, p), shown.id === suggestedId) as string;
  one<HTMLElement>('[data-go-suggested]')!.hidden = !shown || suggestedId === null || shown.id === suggestedId;

  one<HTMLElement>('[data-foot]')!.hidden = page.current === null;
  one<HTMLElement>('[data-all-done]')!.hidden = suggestedId !== null;
  const waiting = page.meta.some((m) => stateOf(m, p) === 'waiting');
  one<HTMLElement>('[data-end="done"]')!.hidden = waiting;
  one<HTMLElement>('[data-end="waiting"]')!.hidden = !waiting;
  // Previous and next, named, with their minutes.
  const n = neighbours(page.order, page.current, stateById(p)) as { prev: string | null; next: string | null };
  for (const dir of ['prev', 'next'] as const) {
    const btn = one<HTMLButtonElement>(`[data-go="${dir}"]`)!;
    const to = n[dir] ? page.byId.get(n[dir]!) : null;
    btn.hidden = !to;
    if (!to) continue;
    btn.dataset.target = to.id;
    btn.title = to.title;
    one('[data-go-title]', btn)!.textContent = to.title;
    one('[data-go-min]', btn)!.textContent = timeOf(to);
  }

  // The address names the open sitting, so a reload or a pasted link comes
  // back to it. Only the fragment changes; the address is otherwise hers.
  const want = page.current ? `#${page.current}` : '';
  if (location.hash !== want) history.replaceState(history.state, '', `${location.pathname}${location.search}${want}`);
  watchHead();
}

// The sticky header's height, so a step scrolled to or tabbed to lands
// below it rather than under it.
let observed: Element | null = null;
const headSize = new ResizeObserver((entries) => {
  const h = Math.ceil(entries[0]?.borderBoxSize?.[0]?.blockSize ?? entries[0]?.contentRect.height ?? 0);
  document.documentElement.style.setProperty('--head-h', `${h}px`);
});
function watchHead() {
  const head = page.current ? one('.sitting-head', page.byId.get(page.current)!.el) : null;
  if (head === observed) return;
  if (observed) headSize.unobserve(observed);
  observed = head;
  if (head) headSize.observe(head);
}

// Small helps ---------------------------------------------------------

const FLASH_MS = 2000;

function flash(btn: HTMLElement, text: string) {
  const was = btn.dataset.label ?? btn.textContent ?? '';
  btn.dataset.label = was;
  btn.textContent = text;
  setTimeout(() => { btn.textContent = was; }, FLASH_MS);
}

function copyCode(btn: HTMLButtonElement) {
  const code = one<HTMLElement>('code', btn.parentElement!);
  if (code) copyText(code.textContent ?? '', code, () => flash(btn, 'Copied'));
}

// An exact value in a step (a title, an address, a setting) copies on a
// click or Enter, so she never has to drag-select it beside another app.
function copyInline(code: HTMLElement) {
  copyText(code.textContent ?? '', code, () => {
    code.dataset.copied = '';
    setTimeout(() => { delete code.dataset.copied; }, 2000);
  });
}

function markCopyable() {
  for (const code of all<HTMLElement>('.sitting .md code')) {
    if (code.closest('pre')) continue;
    code.classList.add('copyable');
    code.tabIndex = 0;
    code.setAttribute('role', 'button');
    code.title = 'Click to copy';
  }
}

// One help panel, moved under whichever step asked.
let helpPanel: HTMLElement;
let helpFor: HTMLButtonElement | null = null;

export const helpOpen = () => helpFor !== null;

export function closeHelp(refocus = false) {
  if (!helpFor) return;
  helpFor.setAttribute('aria-expanded', 'false');
  helpPanel.hidden = true;
  if (refocus) helpFor.focus();
  helpFor = null;
}

// The step's words as she reads them, from the page: its first block.
function stepWords(stepId: string) {
  const text = stepId ? document.getElementById(`step-${stepId}-text`) : null;
  return (text?.firstElementChild ?? text)?.textContent ?? '';
}

// Every "Stuck?" (a step's own, or the one at the sitting's foot) opens
// the same panel and writes the same subject: the sitting, then the step
// if one was chosen.
function openHelp(btn: HTMLButtonElement) {
  if (helpFor === btn) return closeHelp(true);
  closeHelp();
  const m = page.current ? page.byId.get(page.current) : null;
  const subject = helpSubject(m?.title ?? '', stepWords(btn.dataset.stepHelp ?? '')) as string;
  const mail = one<HTMLAnchorElement>('[data-help-mail]', helpPanel)!;
  const email = one<HTMLElement>('[data-help-copy]', helpPanel)!.dataset.email ?? '';
  mail.href = `mailto:${email}?subject=${encodeURIComponent(subject)}`;
  // Under a step, after the step; at the foot, after its line.
  (btn.closest('.foot-help') ?? btn).after(helpPanel);
  helpPanel.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  helpFor = btn;
  mail.focus();
}

// The tools stay unfolded until "Link copied" has been seen, then fold.
function copyLink(btn: HTMLButtonElement) {
  const field = one<HTMLInputElement>('[data-link-field]');
  if (field) field.hidden = true;
  copyText(location.href, field ?? btn, () => {
    flash(one<HTMLElement>('.tool-name', btn) ?? btn, 'Link copied');
    setTimeout(() => closeMore(), FLASH_MS);
  });
}

// How this works ------------------------------------------------------

let intro: HTMLElement | null;

// Until she says Got it on this device. Without storage it shows on every
// visit, which costs one click; never showing it would cost her the page.
function showIntroOnce() {
  intro = one<HTMLElement>('[data-intro]');
  if (intro && recallDevice<boolean>('intro') !== true) intro.hidden = false;
}

function reopenIntro() {
  if (!intro) return;
  leaveBrowse();
  intro.hidden = false;
  intro.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
  one<HTMLElement>('#h-intro', intro)?.focus({ preventScroll: true });
}

function closeIntro() {
  if (!intro) return;
  intro.hidden = true;
  rememberDevice('intro', true);
  if (page.current) one<HTMLElement>('h3', page.byId.get(page.current)!.el)?.focus({ preventScroll: true });
}

export function initSitting() {
  after = one<HTMLElement>('[data-after]')!;
  doneLine = one<HTMLElement>('[data-done-line]')!;
  nextBtn = one<HTMLButtonElement>('[data-next]')!;
  backBtn = one<HTMLElement>('[data-back]')!;
  helpPanel = one<HTMLElement>('[data-help-panel]')!;
  markCopyable();
  showIntroOnce();
  onRender(drawSitting);

  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const code = target.closest<HTMLElement>('code.copyable');
    if (code) { copyInline(code); return; }
    const btn = target.closest<HTMLButtonElement>('button');
    if (!btn) return;
    const d = btn.dataset;
    if (btn === nextBtn && d.target) openSitting(d.target);
    else if (d.go && d.target) openSitting(d.target);
    else if (d.goSuggested !== undefined) { const n = nextOf(view()); if (n) openSitting(n.id); }
    else if (btn.classList.contains('copy')) copyCode(btn);
    else if (d.stepHelp !== undefined) openHelp(btn);
    else if (d.helpCopy !== undefined) copyText(d.email ?? '', one('[data-help-address]')!, () => flash(btn, 'Copied'));
    else if (d.copyLink !== undefined) copyLink(btn);
    else if (d.introClose !== undefined) closeIntro();
    else if (d.introOpen !== undefined) reopenIntro();
  });

  document.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (!t.classList?.contains('copyable') || e.isComposing) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); copyInline(t); }
  });

  // Clicking a step's words ticks it: links, copyable values, the help
  // button, a text selection and the box itself excepted.
  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const row = target.closest<HTMLElement>('[data-step-row]');
    if (!row || target instanceof HTMLInputElement || target.closest('a, button, code.copyable') || getSelection()?.toString()) return;
    one<HTMLInputElement>('input[data-step]', row)?.click();
  });

  // A box ticked with the mouse makes its step the one she is on.
  document.addEventListener('focusin', (e) => {
    const box = e.target as HTMLElement;
    if (!(box instanceof HTMLInputElement) || !box.dataset.step) return;
    const m = page.sittingOfStep.get(box.dataset.step);
    if (m && m.id === page.current && currentStep(m) !== box.dataset.step) {
      chosenStep.set(m.id, box.dataset.step);
      render();
    }
  });

  // A link pasted into this tab's address bar.
  addEventListener('hashchange', () => {
    const id = hashId();
    if (id && id !== page.current) openSitting(id);
  });
}
