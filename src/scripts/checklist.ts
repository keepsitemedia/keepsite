// The checklist dashboard. The server renders the right sitting with the
// right boxes ticked; this keeps it right as boxes are ticked here, saved one
// at a time, and ticked on her other devices.
type Progress = { steps: Record<string, unknown>; skipped: Record<string, unknown>; updatedAt: string | null };
type Summary = { done: number; total: number; stages: { id: string; doneSittings: number; totalSittings: number }[] };
type Reply = { progress: Progress; summary: Summary };
type Boot = Reply & { slug: string; t: string };
type State = 'open' | 'done' | 'skipped' | 'waiting';
type Meta = {
  id: string; el: HTMLElement; title: string; minutes: string;
  alongside: boolean; skippable: boolean; waits: string[]; steps: string[];
};

const SAVE_FAILED = "Couldn't save. Check your connection and tap again.";
const EXPIRED = 'Your PIN expired on this device. Reload the page to enter it again.';
const POLL_MS = 60_000;

const dataEl = document.getElementById('checklist-data');
if (dataEl) start(JSON.parse(dataEl.textContent || '{}') as Boot);

function start(boot: Boot) {
  const all = <T extends Element>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)];
  const one = <T extends Element>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);

  const meta: Meta[] = all<HTMLElement>('article.sitting').map((el) => ({
    id: el.dataset.sitting ?? '',
    el,
    title: el.dataset.title ?? '',
    minutes: el.dataset.minutes ?? '',
    alongside: el.dataset.alongside === 'true',
    skippable: el.dataset.skippable === 'true',
    waits: (el.dataset.waits ?? '').split(' ').filter(Boolean),
    steps: all<HTMLInputElement>('input[type=checkbox]', el).map((i) => i.value),
  }));
  const byId = new Map(meta.map((m) => [m.id, m]));
  const sittingOfStep = new Map(meta.flatMap((m) => m.steps.map((s) => [s, m] as const)));

  let progress = boot.progress;
  let summary = boot.summary;
  let current: string | null = meta.find((m) => !m.el.hidden)?.id ?? null;
  let expired = false;
  // Boxes and skips with a save in flight: what she asked for wins over
  // whatever a poll or another save reports until its own save answers.
  const pendingSteps = new Map<string, boolean>();
  const pendingSkips = new Map<string, boolean>();

  const status = one<HTMLElement>('[data-status]')!;
  const after = one<HTMLElement>('[data-after]')!;
  const doneLine = one<HTMLElement>('[data-done-line]')!;
  const nextBtn = one<HTMLButtonElement>('[data-next]')!;

  const has = (o: Record<string, unknown> | undefined, k: string) => o != null && Object.hasOwn(o, k);
  const overlay = (base: Record<string, unknown>, pending: Map<string, boolean>) => {
    const out = { ...base };
    for (const [k, v] of pending) if (v) out[k] = true; else delete out[k];
    return out;
  };
  const view = (): Progress => ({
    ...progress,
    steps: overlay(progress.steps ?? {}, pendingSteps),
    skipped: overlay(progress.skipped ?? {}, pendingSkips),
  });

  // Mirrors sittingState in content.mjs.
  const isSkipped = (m: Meta, p: Progress) => m.skippable && has(p.skipped, m.id);
  const isDone = (m: Meta, p: Progress) => m.steps.every((s) => has(p.steps, s));
  const stateOf = (m: Meta, p: Progress): State => {
    if (isSkipped(m, p)) return 'skipped';
    if (isDone(m, p)) return 'done';
    const blocked = m.waits.some((id) => {
      const dep = byId.get(id);
      return dep && !isSkipped(dep, p) && !isDone(dep, p);
    });
    return blocked ? 'waiting' : 'open';
  };
  // nextSitting first, then the alongside sittings, as the server chooses.
  const nextAfter = (p: Progress, except: string | null) => {
    const open = meta.filter((m) => m.id !== except && stateOf(m, p) === 'open');
    return open.find((m) => !m.alongside) ?? open[0] ?? null;
  };

  const STATE_LABEL: Record<State, string> = { open: '', done: ' · Done', skipped: ' · Skipped', waiting: ' · Waiting' };

  function render() {
    const p = view();
    const states = new Map(meta.map((m) => [m.id, stateOf(m, p)]));

    for (const box of all<HTMLInputElement>('article.sitting input[type=checkbox]')) box.checked = has(p.steps, box.value);
    for (const m of meta) {
      m.el.hidden = m.id !== current;
      const skip = one<HTMLButtonElement>('button.skip', m.el);
      if (skip) skip.textContent = states.get(m.id) === 'skipped' ? 'Undo skip' : 'Skip this place';
    }

    one('[data-count]')!.textContent = `${summary.done} of ${summary.total} done`;
    const bar = one<HTMLProgressElement>('[data-bar]')!;
    bar.max = Math.max(summary.total, 1);
    bar.value = summary.done;
    for (const row of summary.stages) {
      const el = one<HTMLElement>(`[data-stage-row="${row.id}"]`);
      if (!el) continue;
      one('[data-stage-count]', el)!.textContent = `${row.doneSittings} of ${row.totalSittings}`;
      const sb = one<HTMLProgressElement>('progress', el)!;
      sb.max = Math.max(row.totalSittings, 1);
      sb.value = row.doneSittings;
    }

    for (const li of all<HTMLElement>('[data-road]')) {
      const st = states.get(li.dataset.road ?? '') ?? 'open';
      li.dataset.state = st;
      if (li.dataset.road === current) li.setAttribute('aria-current', 'true'); else li.removeAttribute('aria-current');
      one<HTMLElement>('.road-open', li)!.hidden = st === 'waiting';
      one<HTMLElement>('.road-waiting', li)!.hidden = st !== 'waiting';
      one('[data-state-label]', li)!.textContent = STATE_LABEL[st];
    }

    const pickable = (id: string) => states.get(id) === 'open' && id !== current;
    const alsoItems = all<HTMLElement>('[data-also-item]');
    for (const li of alsoItems) li.hidden = !pickable(li.dataset.alsoItem ?? '');
    one<HTMLElement>('[data-also]')!.hidden = alsoItems.every((li) => li.hidden);
    const picks = all<HTMLElement>('[data-pick]');
    for (const li of picks) li.hidden = !pickable(li.dataset.pick ?? '');
    one<HTMLElement>('[data-others]')!.hidden = picks.every((li) => li.hidden);

    one<HTMLElement>('[data-asides]')!.hidden = current === null;
    one<HTMLElement>('[data-all-done]')!.hidden = nextAfter(p, null) !== null;
    const help = one<HTMLAnchorElement>('[data-help]');
    if (help && current) {
      const url = new URL(help.href);
      help.href = `mailto:${url.pathname}?subject=${encodeURIComponent(byId.get(current)?.title ?? '')}`;
    }
  }

  function openSitting(id: string) {
    const m = byId.get(id);
    if (!m || stateOf(m, view()) === 'waiting') return;
    after.hidden = true;
    current = id;
    render();
    one<HTMLElement>('h3', m.el)?.focus();
  }

  // After a sitting finishes or is skipped: say so and offer the next one,
  // but leave Next up where it is until she asks.
  function showAfter(m: Meta, finished: boolean) {
    const next = nextAfter(view(), m.id);
    doneLine.hidden = !finished;
    doneLine.textContent = `Done: ${m.title}.`;
    nextBtn.hidden = !next;
    if (next) {
      nextBtn.textContent = `Next: ${next.title} · ${next.minutes} min`;
      nextBtn.dataset.target = next.id;
    }
    after.hidden = !finished && !next;
    after.classList.remove('fade');
    void after.offsetWidth;
    after.classList.add('fade');
  }

  // Older answers lose to newer ones: a poll that read before a save
  // landed must not undo it.
  function accept(r: Reply) {
    const mine = progress.updatedAt;
    const theirs = r.progress?.updatedAt;
    if (mine && theirs && theirs < mine) return;
    progress = r.progress;
    summary = r.summary;
  }

  function say(text: string) { status.textContent = text; }

  async function call(url: string, init?: RequestInit): Promise<'ok' | 'failed' | 'expired'> {
    try {
      const res = await fetch(url, { credentials: 'same-origin', ...init });
      if (res.status === 401) return 'expired';
      if (!res.ok) return 'failed';
      accept((await res.json()) as Reply);
      return 'ok';
    } catch {
      return 'failed';
    }
  }

  const post = (body: object) => call('/checklist/api/step', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug: boot.slug, t: boot.t, ...body }),
  });

  function settle(result: 'ok' | 'failed' | 'expired') {
    if (result === 'expired') { expired = true; say(EXPIRED); }
    else if (result === 'failed') say(SAVE_FAILED);
    else if (status.textContent && !expired) say('');
  }

  async function save(pending: Map<string, boolean>, id: string, value: boolean, body: object) {
    pending.set(id, value);
    render();
    const result = await post(body);
    // A later tap on the same box owns it now; its own save will settle it.
    const mine = pending.get(id) === value;
    if (mine) pending.delete(id);
    settle(result);
    render();
    return mine && result === 'ok';
  }

  async function tick(box: HTMLInputElement) {
    const id = box.value;
    const value = box.checked;
    const m = sittingOfStep.get(id);
    if (!value && m?.id === current) after.hidden = true;
    const saved = await save(pendingSteps, id, value, { id, done: value });
    if (saved && value && m && m.id === current && isDone(m, view())) showAfter(m, true);
  }

  async function skip(m: Meta) {
    const value = !isSkipped(m, view());
    if (!value) after.hidden = true;
    const saved = await save(pendingSkips, m.id, value, { sitting: m.id, skipped: value });
    if (saved && value && m.id === current) showAfter(m, false);
  }

  async function poll() {
    if (document.hidden || expired) return;
    const q = new URLSearchParams({ slug: boot.slug, t: boot.t });
    const result = await call(`/checklist/api/progress?${q}`);
    if (result === 'expired') settle(result);
    if (result !== 'ok') return;
    // Ticked on another device while this one showed "Everything is ticked."
    if (current === null) current = nextAfter(view(), null)?.id ?? null;
    render();
  }

  function copy(btn: HTMLButtonElement) {
    const code = one<HTMLElement>('code', btn.parentElement!);
    if (!code) return;
    const select = () => {
      const range = document.createRange();
      range.selectNodeContents(code);
      const sel = getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    };
    if (!navigator.clipboard) return select();
    navigator.clipboard.writeText(code.textContent ?? '').then(() => {
      btn.textContent = 'Copied';
      setTimeout(() => { btn.textContent = 'Copy'; }, 2000);
    }, select);
  }

  document.addEventListener('change', (e) => {
    const box = e.target as HTMLElement;
    if (box instanceof HTMLInputElement && box.type === 'checkbox' && box.closest('article.sitting')) tick(box);
  });

  document.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!btn) return;
    if (btn.dataset.open) openSitting(btn.dataset.open);
    else if (btn === nextBtn && btn.dataset.target) openSitting(btn.dataset.target);
    else if (btn.classList.contains('copy')) copy(btn);
    else if (btn.classList.contains('skip')) {
      const m = byId.get(btn.closest<HTMLElement>('article.sitting')?.dataset.sitting ?? '');
      if (m) skip(m);
    }
  });

  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  setInterval(() => { if (!document.hidden) poll(); }, POLL_MS);

  // A restored page (back button, or a browser that keeps form state) can
  // show boxes that no longer match what was saved.
  render();
}
