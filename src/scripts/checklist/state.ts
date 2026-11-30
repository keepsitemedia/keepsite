// What every part of the page reads: the boot data, the sittings found in
// the page, progress as the server last said it plus the saves still in
// flight, and which sitting is open. One render() redraws every part.
import { sittingState, suggested } from '../../../netlify/functions/lib/checklist/content.mjs';
import { suggestedOrder } from '../../../netlify/functions/lib/checklist/order.mjs';

export type Progress = { steps: Record<string, unknown>; skipped: Record<string, unknown>; updatedAt: string | null };
export type Summary = { done: number; total: number; stages: { id: string; doneSittings: number; totalSittings: number }[] };
export type Reply = { progress: Progress; summary: Summary };
// The shape of every sitting, so the state rules in content.mjs run here
// on the same input the server gives them.
export type SkSitting = { id: string; stage: string; minutes: number; alongside: boolean; skippable: boolean; waitsOn: string[]; steps: { id: string }[] };
export type SkStage = { id: string; sittings: SkSitting[] };
export type Skeleton = { stages: SkStage[] };
export type Boot = Reply & { slug: string; t: string; texts: Record<string, { head: string; steps: string[] }>; skeleton: Skeleton };
export type State = 'open' | 'done' | 'skipped' | 'waiting';
export type Item = { id: string; title: string; stage: string; where: string | null; kind: string | null; minutes: number; text: string };
export type Meta = { id: string; el: HTMLElement; title: string; minutes: string; where: string; sk: SkSitting; item: Item; steps: string[] };

export const all = <T extends Element>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)];
export const one = <T extends Element>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);

type Page = {
  boot: Boot;
  dataEl: HTMLElement;
  root: HTMLElement;
  skeleton: Skeleton;
  meta: Meta[];
  byId: Map<string, Meta>;
  sittingOfStep: Map<string, Meta>;
  stepBoxes: HTMLInputElement[];
  order: string[];
  progress: Progress;
  summary: Summary;
  current: string | null;
  // Whether she chose the open sitting herself rather than taking the
  // suggestion, and how the page came to open it.
  picked: boolean;
  how: 'suggested' | 'resume' | 'link' | 'pick';
  expired: boolean;
  // Boxes and skips with a save in flight: what she asked for wins over
  // whatever a poll or another save reports until its own save answers.
  pendingSteps: Map<string, boolean>;
  pendingSkips: Map<string, boolean>;
  browseOpen: boolean;
};

export let page: Page;

export function initState(boot: Boot, dataEl: HTMLElement) {
  const skeleton = boot.skeleton;
  const skById = new Map(skeleton.stages.flatMap((st) => st.sittings).map((s) => [s.id, s]));
  const meta: Meta[] = all<HTMLElement>('article.sitting').filter((el) => skById.has(el.dataset.sitting ?? '')).map((el) => {
    const id = el.dataset.sitting ?? '';
    const title = el.dataset.title ?? '';
    const minutes = el.dataset.minutes ?? '';
    const texts = boot.texts?.[id];
    const steps = texts?.steps ?? [];
    return {
      id, el, title, minutes, steps,
      where: el.dataset.where ?? '',
      sk: skById.get(id)!,
      item: {
        id, title, minutes: Number(minutes),
        stage: el.dataset.stage ?? '',
        where: el.dataset.where ?? null,
        kind: el.dataset.kind ?? null,
        text: (texts ? [texts.head, ...steps].join('\n') : title).toLowerCase(),
      },
    };
  });
  page = {
    boot, dataEl,
    root: one<HTMLElement>('main.cl')!,
    skeleton,
    meta,
    byId: new Map(meta.map((m) => [m.id, m])),
    sittingOfStep: new Map(meta.flatMap((m) => m.sk.steps.map((s) => [s.id, m] as const))),
    // Only boxes the server rendered for a step; a task list inside a
    // context's markdown is not one.
    stepBoxes: all<HTMLInputElement>('article.sitting input[data-step]'),
    order: suggestedOrder(skeleton) as string[],
    progress: boot.progress,
    summary: boot.summary,
    current: meta.find((m) => !m.el.hidden)?.id ?? null,
    picked: false,
    how: 'suggested',
    expired: false,
    pendingSteps: new Map(),
    pendingSkips: new Map(),
    browseOpen: false,
  };
}

const overlay = (base: Record<string, unknown>, pending: Map<string, boolean>) => {
  const out = { ...base };
  for (const [k, v] of pending) if (v) out[k] = true; else delete out[k];
  return out;
};

/** Progress as she sees it: the server's, with her saves in flight on top. */
export const view = (): Progress => ({
  ...page.progress,
  steps: overlay(page.progress.steps ?? {}, page.pendingSteps),
  skipped: overlay(page.progress.skipped ?? {}, page.pendingSkips),
});

export const has = (o: Record<string, unknown> | undefined, k: string) => o != null && Object.hasOwn(o, k);
export const stateOf = (m: Meta, p: Progress) => sittingState(m.sk, page.skeleton, p) as State;
/** By id, for the order rules; undefined for an id the page does not have. */
export const stateById = (p: Progress) => (id: string): State | undefined => {
  const m = page.byId.get(id);
  return m ? stateOf(m, p) : undefined;
};
// The sitting the server would open: the main line, then alongside.
export const nextOf = (p: Progress) => {
  const id = suggested(page.skeleton, p) as string | null;
  return id ? page.byId.get(id) ?? null : null;
};

// Each part registers how it redraws; render() runs them in order.
const parts: (() => void)[] = [];
export const onRender = (fn: () => void) => { parts.push(fn); };
export function render() {
  for (const fn of parts) fn();
}

/**
 * Puts focus back where something was opened from; when that was the page
 * itself (a key pressed from nowhere) or is gone, on the open sitting's
 * heading, so the next Tab starts from the work and not the page top.
 */
export function returnFocus(to: HTMLElement | null) {
  const usable = to && to !== document.body && to !== document.documentElement && to.isConnected && to.getClientRects().length > 0;
  if (usable) { to.focus({ preventScroll: true }); return; }
  const m = page.current ? page.byId.get(page.current) : null;
  if (m) one<HTMLElement>('h3', m.el)?.focus({ preventScroll: true });
}
