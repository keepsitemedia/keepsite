// The checklist dashboard. The server renders the right sitting with the
// right boxes ticked; this keeps it right as boxes are ticked here, saved one
// at a time in the order she ticked them, and ticked on her other devices. Browse is the one way to see
// many sittings at once, and it stays closed until she asks for it.
import { matchSitting, sortSittings } from '../../netlify/functions/lib/checklist/filter.mjs';
import { sittingState, suggested, picks } from '../../netlify/functions/lib/checklist/content.mjs';
import { saveQueue, timeoutSignal, disagreeing, nextStatus } from '../../netlify/functions/lib/checklist/save-queue.mjs';

type Progress = { steps: Record<string, unknown>; skipped: Record<string, unknown>; updatedAt: string | null };
type Summary = { done: number; total: number; stages: { id: string; doneSittings: number; totalSittings: number }[] };
type Reply = { progress: Progress; summary: Summary };
// The shape of every sitting, so the state rules in content.mjs run here
// on the same input the server gives them.
type SkSitting = { id: string; stage: string; alongside: boolean; skippable: boolean; waitsOn: string[]; steps: { id: string }[] };
type Skeleton = { stages: { id: string; sittings: SkSitting[] }[] };
type Boot = Reply & { slug: string; t: string; texts: Record<string, { head: string; steps: string[] }>; skeleton: Skeleton };
type State = 'open' | 'done' | 'skipped' | 'waiting';
type Item = { id: string; title: string; stage: string; where: string | null; kind: string | null; minutes: number; text: string };
type Meta = { id: string; el: HTMLElement; title: string; minutes: string; sk: SkSitting; item: Item };
type Status = 'todo' | 'done' | 'all';
type Sort = 'suggested' | 'shortest';
type Filters = {
  q: string; status: Status; where: string | null; kind: string | null;
  stage: string | null; maxMinutes: number | null; sort: Sort;
};

const SAVE_FAILED = "Couldn't save. Check your connection and tap again.";
const STALE = 'This checklist was updated. Reload the page.';
const EXPIRED = 'Your PIN expired on this device. Reload the page to enter it again.';
const POLL_MS = 60_000;
// A request on a bad connection can hang without failing; past this it
// counts as failed. data-save-timeout lets a browser test shorten it.
const TIMEOUT_MS = 15_000;
const PAGE = 10;
const DEFAULTS: Filters = { q: '', status: 'todo', where: null, kind: null, stage: null, maxMinutes: null, sort: 'suggested' };

const dataEl = document.getElementById('checklist-data');
if (dataEl) start(JSON.parse(dataEl.textContent || '{}') as Boot);

function start(boot: Boot) {
  const all = <T extends Element>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)];
  const one = <T extends Element>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);

  const skeleton = boot.skeleton;
  const skById = new Map(skeleton.stages.flatMap((st) => st.sittings).map((s) => [s.id, s]));
  const meta: Meta[] = all<HTMLElement>('article.sitting').filter((el) => skById.has(el.dataset.sitting ?? '')).map((el) => {
    const id = el.dataset.sitting ?? '';
    const title = el.dataset.title ?? '';
    const minutes = el.dataset.minutes ?? '';
    return {
      id, el, title, minutes,
      sk: skById.get(id)!,
      item: {
        id, title, minutes: Number(minutes),
        stage: el.dataset.stage ?? '',
        where: el.dataset.where ?? null,
        kind: el.dataset.kind ?? null,
        text: boot.texts?.[id] ? [boot.texts[id].head, ...boot.texts[id].steps].join('\n').toLowerCase() : title.toLowerCase(),
      },
    };
  });
  const byId = new Map(meta.map((m) => [m.id, m]));
  const sittingOfStep = new Map(meta.flatMap((m) => m.sk.steps.map((s) => [s.id, m] as const)));
  // Only boxes the server rendered for a step; a task list inside a
  // context's markdown is not one.
  const stepBoxes = all<HTMLInputElement>('article.sitting input[data-step]');

  let progress = boot.progress;
  let summary = boot.summary;
  let current: string | null = meta.find((m) => !m.el.hidden)?.id ?? null;
  // Whether she chose the open sitting herself rather than taking the
  // suggestion; it sets the eyebrow above it.
  let picked = false;
  let expired = false;
  // Boxes and skips with a save in flight: what she asked for wins over
  // whatever a poll or another save reports until its own save answers.
  const pendingSteps = new Map<string, boolean>();
  const pendingSkips = new Map<string, boolean>();
  // AbortSignal.timeout throws on a negative or unbounded value, which
  // would fail every save at once.
  const asked = Number(dataEl?.dataset.saveTimeout);
  const timeoutMs = Number.isFinite(asked) && asked > 0 ? Math.min(asked, 60_000) : TIMEOUT_MS;

  const status = one<HTMLElement>('[data-status]')!;
  const after = one<HTMLElement>('[data-after]')!;
  const doneLine = one<HTMLElement>('[data-done-line]')!;
  const nextBtn = one<HTMLButtonElement>('[data-next]')!;
  const nextSection = one<HTMLElement>('section.next')!;
  const backRow = one<HTMLElement>('[data-back-row]')!;
  const eyebrow = one<HTMLElement>('[data-eyebrow]')!;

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

  const has = (o: Record<string, unknown> | undefined, k: string) => o != null && Object.hasOwn(o, k);
  const stateOf = (m: Meta, p: Progress) => sittingState(m.sk, skeleton, p) as State;
  // The sitting the server would open: the main line, then alongside.
  const nextOf = (p: Progress) => {
    const id = suggested(skeleton, p) as string | null;
    return id ? byId.get(id) ?? null : null;
  };

  // Status messages ---------------------------------------------------

  // Errors show under the steps; info ("Copied", "Done: …") is already on
  // screen elsewhere and is only announced. nextStatus decides which wins.
  type Shown = { kind: 'expired' | 'stale' | 'failed' | 'info'; text: string };
  let shown: Shown | null = null;
  function say(incoming: Shown | { clear: Shown['kind']; text?: string }) {
    const next = nextStatus(shown, incoming) as Shown | null;
    // Unchanged is not rewritten, so a run of failures is announced once.
    if (next === shown) return;
    shown = next;
    status.classList.toggle('visually-hidden', next?.kind === 'info');
    status.textContent = next?.text ?? '';
  }

  // Browse ------------------------------------------------------------

  const browse = one<HTMLElement>('[data-browse]')!;
  const search = one<HTMLInputElement>('[data-f="q"]', browse)!;
  const selectOf = (name: string) => one<HTMLSelectElement>(`select[data-f="${name}"]`, browse);
  const results = one<HTMLElement>('[data-results]', browse)!;
  const countEl = one<HTMLElement>('[data-browse-count]', browse)!;
  const emptyEl = one<HTMLElement>('[data-empty]', browse)!;
  const moreBtn = one<HTMLButtonElement>('[data-more]', browse)!;
  const barClear = one<HTMLButtonElement>('.browse-bar [data-clear]', browse)!;
  const rows = new Map(all<HTMLElement>('[data-row]', results).map((li) => [li.dataset.row ?? '', li]));
  const items = meta.map((m) => m.item);
  const storeKey = `ks-cl-filters-${boot.slug}`;

  // Stored values that no longer exist in the content fall back to Any.
  const option = (name: string, v: unknown) => {
    const sel = selectOf(name);
    return typeof v === 'string' && v !== '' && sel && [...sel.options].some((o) => o.value === v) ? v : null;
  };
  function loadFilters(): Filters {
    let raw: Record<string, unknown> | null = null;
    try { raw = JSON.parse(localStorage.getItem(storeKey) ?? 'null'); } catch { raw = null; }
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
  function saveFilters() {
    try { localStorage.setItem(storeKey, JSON.stringify(filters)); } catch { /* the page works without storage */ }
  }

  let filters = loadFilters();
  let limit = PAGE;
  let browseOpen = false;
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
  }

  // Rows are rendered once on the server; filtering only toggles hidden,
  // and the list is reordered only when the order itself changes.
  function runFilter() {
    const p = view();
    const ordered = sortSittings(items, filters.sort) as Item[];
    const key = ordered.map((i) => i.id).join(' ');
    if (key !== domOrder) {
      for (const i of ordered) results.append(rows.get(i.id)!);
      domOrder = key;
    }
    let n = 0;
    for (const i of ordered) {
      const hit = matchSitting(i, stateOf(byId.get(i.id)!, p), filters);
      if (hit) n += 1;
      const hide = !hit || n > limit;
      const li = rows.get(i.id)!;
      if (li.hidden !== hide) li.hidden = hide;
    }
    if (n !== lastCount) {
      countEl.textContent = `${n} ${n === 1 ? 'sitting' : 'sittings'}`;
      lastCount = n;
    }
    results.hidden = n === 0;
    emptyEl.hidden = n !== 0;
    // The empty message carries its own Clear filters.
    barClear.hidden = n === 0;
    moreBtn.hidden = n <= limit;
  }

  function changed() {
    limit = PAGE;
    saveFilters();
    runFilter();
  }

  function showBrowse() {
    browseOpen = true;
    browse.hidden = false;
    nextSection.hidden = true;
    writeControls();
    render();
  }

  function openBrowse(from: HTMLElement, preset?: Partial<Filters>) {
    if (preset) {
      filters = { ...DEFAULTS, sort: filters.sort, ...preset };
      limit = PAGE;
      saveFilters();
    }
    opener = from;
    showBrowse();
    search.focus();
  }

  function hideBrowse() {
    browseOpen = false;
    browse.hidden = true;
    nextSection.hidden = false;
    render();
  }

  function closeBrowse() {
    hideBrowse();
    if (opener?.isConnected && opener.getClientRects().length) opener.focus();
    else if (current) one<HTMLElement>('h3', byId.get(current)!.el)?.focus();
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

  // Rendering ---------------------------------------------------------

  const STATE_LABEL: Record<State, string> = { open: '', done: 'Done', skipped: 'Skipped', waiting: 'Waiting' };

  function render() {
    const p = view();
    const states = new Map(meta.map((m) => [m.id, stateOf(m, p)]));

    for (const box of stepBoxes) box.checked = has(p.steps, box.dataset.step ?? '');
    for (const m of meta) {
      m.el.hidden = m.id !== current;
      const skip = one<HTMLButtonElement>('button.skip', m.el);
      if (skip) skip.textContent = states.get(m.id) === 'skipped' ? 'Undo skip' : (skip.dataset.skipLabel ?? 'Skip this one');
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

    for (const [id, li] of rows) {
      const st = states.get(id) ?? 'open';
      if (li.dataset.state === st) continue;
      li.dataset.state = st;
      one<HTMLElement>('.result-open', li)!.hidden = st === 'waiting';
      one<HTMLElement>('.result-waiting', li)!.hidden = st !== 'waiting';
      one('[data-state-label]', li)!.textContent = STATE_LABEL[st];
    }
    if (browseOpen) runFilter();

    const pickable = (id: string) => states.get(id) === 'open' && id !== current;
    const alsoItems = all<HTMLElement>('[data-also-item]');
    for (const li of alsoItems) li.hidden = !pickable(li.dataset.alsoItem ?? '');
    // While browsing, the results are the list; Also open would repeat them.
    one<HTMLElement>('[data-also]')!.hidden = browseOpen || alsoItems.every((li) => li.hidden);
    // A handful, not every open sitting; Browse all is the way to the rest.
    const offered = new Set(picks(meta.map((m) => m.id), (id: string) => states.get(id), current) as string[]);
    const pickItems = all<HTMLElement>('[data-pick]');
    for (const li of pickItems) li.hidden = !offered.has(li.dataset.pick ?? '');
    one<HTMLElement>('[data-others]')!.hidden = offered.size === 0;

    eyebrow.textContent = picked ? 'Your pick' : 'Next up';
    one<HTMLElement>('[data-asides]')!.hidden = current === null;
    one<HTMLElement>('[data-all-done]')!.hidden = nextOf(p) !== null;
    const help = one<HTMLAnchorElement>('[data-help]');
    if (help && current) {
      help.href = `mailto:${help.dataset.email}?subject=${encodeURIComponent(byId.get(current)?.title ?? '')}`;
    }
  }

  function openSitting(id: string, fromResults = false) {
    const m = byId.get(id);
    if (!m || stateOf(m, view()) === 'waiting') return;
    after.hidden = true;
    backRow.hidden = !fromResults;
    current = id;
    picked = id !== nextOf(view())?.id;
    render();
    one<HTMLElement>('h3', m.el)?.focus();
  }

  function chooseResult(id: string) {
    lastResult = id;
    resultScroll = window.scrollY;
    hideBrowse();
    openSitting(id, true);
  }

  // After a sitting finishes or is skipped: say so and offer the next one,
  // but leave Next up where it is until she asks.
  function showAfter(m: Meta, finished: boolean) {
    const n = nextOf(view());
    const next = n && n.id !== m.id ? n : null;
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
    if (finished) say({ kind: 'info', text: doneLine.textContent ?? '' });
  }

  // Saving and polling ------------------------------------------------

  // Older answers lose to newer ones: a poll that read before a save
  // landed must not undo it.
  function accept(r: Reply) {
    const mine = progress.updatedAt;
    const theirs = r.progress?.updatedAt;
    if (mine && theirs && theirs < mine) return;
    progress = r.progress;
    summary = r.summary;
  }

  type Result = 'ok' | 'failed' | 'expired' | 'stale';
  async function call(url: string, init?: RequestInit): Promise<Result> {
    try {
      const res = await fetch(url, { credentials: 'same-origin', ...init });
      if (res.status === 401) return 'expired';
      // The step was removed by a content upload after this page loaded.
      if (res.status === 400) {
        const body = await res.json().catch(() => null);
        return body?.error === 'unknown step' ? 'stale' : 'failed';
      }
      if (!res.ok) return 'failed';
      accept((await res.json()) as Reply);
      return 'ok';
    } catch {
      // A network error, or a timeout aborting the request through its signal.
      return 'failed';
    }
  }

  const post = (body: object, signal: AbortSignal) => call('/checklist/api/step', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug: boot.slug, t: boot.t, ...body }),
  });

  // The saves the failure message is about, each with the value she asked
  // for. A later save of something else working must not clear it, or she
  // may never see that a box reverted; it goes when she next acts, when each
  // of these saves after all, or when a poll shows the server holds them.
  let failed = new Map<string, boolean>();

  // superseded: a newer save of the same box is queued or in flight, and
  // its answer, not this one, says whether her last wish was kept.
  function settle(result: Result, key = '', value = false, superseded = false) {
    if (result === 'expired') { expired = true; say({ kind: 'expired', text: EXPIRED }); }
    else if (result === 'stale') say({ kind: 'stale', text: STALE });
    else if (result === 'failed') {
      if (superseded) return;
      failed.set(key, value);
      say({ kind: 'failed', text: SAVE_FAILED });
    }
    else {
      failed.delete(key);
      if (!failed.size) say({ clear: 'failed' });
    }
  }

  function acted() {
    failed.clear();
    say({ clear: 'failed' });
  }

  // The latest save asked for each box, by number.
  const latest = new Map<string, number>();

  // A save that timed out may still have reached the server, so once the
  // queue is empty after a failure, ask the server what it holds.
  const enqueue = saveQueue(async (body: object, signal: AbortSignal) => {
    const result = await post(body, signal);
    if (result !== 'ok') throw result;
    return result;
  }, { timeoutMs, onIdle: (anyFailed: boolean) => { if (anyFailed) poll(); } });

  async function save(pending: Map<string, boolean>, id: string, value: boolean, body: object) {
    const key = `${pending === pendingSteps ? 'step' : 'skip'}:${id}`;
    const seq = (latest.get(key) ?? 0) + 1;
    latest.set(key, seq);
    pending.set(id, value);
    render();
    const result: Result = await enqueue(body).then(
      () => 'ok' as const,
      (e: unknown) => (e === 'expired' || e === 'stale' ? e : 'failed'),
    );
    // A later tap on the same box owns it now; its own save will settle it.
    const mine = latest.get(key) === seq;
    if (mine) pending.delete(id);
    // Whatever the Done line claimed may no longer be true.
    if (result !== 'ok') after.hidden = true;
    settle(result, key, value, !mine);
    render();
    return mine && result === 'ok';
  }

  async function tick(box: HTMLInputElement) {
    const id = box.dataset.step ?? '';
    const value = box.checked;
    acted();
    const m = sittingOfStep.get(id);
    if (!value && m?.id === current) after.hidden = true;
    const saved = await save(pendingSteps, id, value, { id, done: value });
    // Done is what the server holds, not what is still in flight: a second
    // quick tick that later fails must not have announced it.
    if (saved && value && m && m.id === current && stateOf(m, progress) === 'done') showAfter(m, true);
  }

  async function skip(m: Meta) {
    const value = stateOf(m, view()) !== 'skipped';
    acted();
    if (!value) after.hidden = true;
    const saved = await save(pendingSkips, m.id, value, { sitting: m.id, skipped: value });
    if (saved && value && m.id === current && stateOf(m, progress) === 'skipped') showAfter(m, false);
  }

  async function poll() {
    if (document.hidden || expired) return;
    const q = new URLSearchParams({ slug: boot.slug, t: boot.t });
    const t = timeoutSignal(timeoutMs);
    // A poll that times out is skipped; the next one tries again.
    const result = await call(`/checklist/api/progress?${q}`, { signal: t.signal });
    t.clear();
    if (result === 'expired') settle(result);
    if (result !== 'ok') return;
    // A save that timed out may have landed; then "tap again" is wrong.
    if (failed.size) {
      failed = disagreeing(failed, progress);
      if (!failed.size) say({ clear: 'failed' });
    }
    // Ticked on another device while this one showed "Everything is ticked."
    if (current === null) {
      current = nextOf(view())?.id ?? null;
      picked = false;
    }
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
      say({ kind: 'info', text: 'Copied' });
      setTimeout(() => {
        btn.textContent = 'Copy';
        say({ clear: 'info', text: 'Copied' });
      }, 2000);
    }, select);
  }

  // Events ------------------------------------------------------------

  document.addEventListener('change', (e) => {
    const el = e.target as HTMLElement;
    if (el instanceof HTMLInputElement && el.dataset.step && el.closest('article.sitting')) tick(el);
    if (el instanceof HTMLSelectElement && el.dataset.f) {
      const v = el.value;
      if (el.dataset.f === 'where' || el.dataset.f === 'kind' || el.dataset.f === 'stage') filters[el.dataset.f] = v || null;
      else if (el.dataset.f === 'maxMinutes') filters.maxMinutes = v ? Number(v) : null;
      else if (el.dataset.f === 'sort') filters.sort = v === 'shortest' ? 'shortest' : 'suggested';
      changed();
    }
  });

  search.addEventListener('input', () => {
    filters.q = search.value;
    changed();
  });

  document.addEventListener('click', (e) => {
    // The step text is not a label (it can hold lists), so a click on it is
    // handed to its box: links, a text selection and the box itself excepted.
    const target = e.target as HTMLElement;
    const row = target.closest<HTMLElement>('[data-step-row]');
    if (row && !(target instanceof HTMLInputElement) && !target.closest('a') && !getSelection()?.toString()) {
      one<HTMLInputElement>('input[data-step]', row)?.click();
      return;
    }
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!btn) return;
    const d = btn.dataset;
    if (d.open) openSitting(d.open);
    else if (d.openResult) chooseResult(d.openResult);
    else if (btn === nextBtn && d.target) openSitting(d.target);
    else if (d.browseOpen !== undefined) openBrowse(btn);
    else if (d.browseStage) openBrowse(btn, { stage: d.browseStage, status: 'all' });
    else if (d.browseClose !== undefined) closeBrowse();
    else if (d.back !== undefined) backToResults(btn);
    else if (d.statusBtn) {
      filters.status = d.statusBtn as Status;
      writeControls();
      changed();
    }
    else if (d.clear !== undefined) clearFilters();
    else if (d.more !== undefined) showMore();
    else if (btn.classList.contains('copy')) copy(btn);
    else if (btn.classList.contains('skip')) {
      const m = byId.get(btn.closest<HTMLElement>('article.sitting')?.dataset.sitting ?? '');
      if (m) skip(m);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !browseOpen || e.isComposing || e.defaultPrevented) return;
    // In a search field Escape would also clear the words she typed.
    e.preventDefault();
    closeBrowse();
  });

  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  setInterval(() => { if (!document.hidden) poll(); }, POLL_MS);

  // A restored page (back button, or a browser that keeps form state) can
  // show boxes that no longer match what was saved.
  render();
}
