// Shared by the server and the page script, so it imports nothing.
export const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);

// Optional sitting strings: [key, max length].
const LABELS = [['where', 40], ['kind', 40], ['skipLabel', 60]];

export function validateContent(doc) {
  const errors = [];
  if (!isObj(doc)) return ['content: not an object'];

  const seen = new Set();
  const claim = (id, where) => {
    if (typeof id !== 'string' || !ID.test(id)) {
      errors.push(`${where}: invalid id ${JSON.stringify(id)}`);
    } else if (seen.has(id)) {
      errors.push(`${id}: duplicate id`);
    } else {
      seen.add(id);
    }
  };
  // A list that is there but is not an array is a typo to report, not an
  // empty list to skip over.
  const optionalList = (obj, key, where) => {
    if (obj[key] === undefined) return [];
    if (Array.isArray(obj[key])) return obj[key];
    errors.push(`${where}: ${key} must be an array`);
    return [];
  };

  if (typeof doc.helpEmail !== 'string' || !doc.helpEmail.includes('@')) {
    errors.push('helpEmail: must contain @');
  }
  optionalList(doc, 'sharedLinks', 'content').forEach((l, i) => {
    if (!isObj(l) || typeof l.url !== 'string' || !l.url.startsWith('https://')) {
      errors.push(`sharedLinks[${i}]: url must start with https://`);
    }
  });
  for (const key of ['reference', 'habits']) {
    optionalList(doc, key, 'content').forEach((x, i) => claim(isObj(x) ? x.id : undefined, `${key}[${i}]`));
  }

  if (doc.stages !== undefined && !Array.isArray(doc.stages)) {
    errors.push('content: stages must be an array');
  } else if (!Array.isArray(doc.stages) || doc.stages.length === 0) {
    errors.push('stages: must be a non-empty array');
  }
  const sittingIds = new Set();
  const sittings = [];
  list(doc.stages).forEach((stage, i) => {
    if (!isObj(stage)) return errors.push(`stages[${i}]: not an object`);
    claim(stage.id, `stages[${i}]`);
    // Shown as text in the plan: one sentence, so no line breaks, and no
    // tags that would print as themselves.
    if (stage.summary !== undefined) {
      const s = stage.summary;
      if (typeof s !== 'string' || s.trim() === '' || s.length > 140 || /[\r\n<>]/.test(s)) {
        errors.push(`${stage.id ?? `stages[${i}]`}: summary must be one line of plain text, 1 to 140 characters`);
      }
    }
    if (!Array.isArray(stage.sittings)) errors.push(`${stage.id ?? `stages[${i}]`}: sittings must be an array`);
    list(stage.sittings).forEach((s, j) => {
      const where = `stages[${i}].sittings[${j}]`;
      if (!isObj(s)) return errors.push(`${where}: not an object`);
      claim(s.id, where);
      if (typeof s.id === 'string') sittingIds.add(s.id);
      sittings.push([s, s.id ?? where]);
    });
  });

  const graph = new Map();
  for (const [s, name] of sittings) {
    if (!Number.isInteger(s.minutes) || s.minutes < 5 || s.minutes > 45) {
      errors.push(`${name}: minutes must be an integer from 5 to 45`);
    }
    if (s.steps !== undefined && !Array.isArray(s.steps)) {
      errors.push(`${name}: steps must be an array`);
    } else if (!Array.isArray(s.steps) || s.steps.length === 0) {
      errors.push(`${name}: needs at least one step`);
    }
    list(s.steps).forEach((st, k) => claim(isObj(st) ? st.id : undefined, `${name}.steps[${k}]`));
    optionalList(s, 'haveReady', name);
    for (const [key, max] of LABELS) {
      if (s[key] === undefined) continue;
      if (typeof s[key] !== 'string' || s[key] === '' || s[key].length > max) {
        errors.push(`${name}: ${key} must be text of 1 to ${max} characters`);
      }
    }
    if (s.skipLabel !== undefined && s.skippable !== true) {
      errors.push(`${name}: skipLabel needs skippable: true`);
    }
    const waits = optionalList(s, 'waitsOn', name);
    for (const w of waits) {
      if (w === s.id) errors.push(`${name}: waitsOn names its own sitting`);
      else if (!sittingIds.has(w)) errors.push(`${name}: waitsOn names unknown sitting ${JSON.stringify(w)}`);
    }
    if (waits.length > 0 && (typeof s.waitsNote !== 'string' || s.waitsNote === '')) {
      errors.push(`${name}: waitsOn needs a waitsNote`);
    }
    if (typeof s.id === 'string') graph.set(s.id, waits.filter((w) => w !== s.id && sittingIds.has(w)));
  }
  for (const cycle of waitCycles(graph)) errors.push(`waitsOn cycle: ${cycle.join(' -> ')}`);
  return errors;
}

// Each cycle once, as the path that closes it ("a -> b -> a"). A cycle
// would leave every sitting in it waiting for ever.
function waitCycles(graph) {
  const cycles = [];
  const state = new Map(); // id -> 'active' | 'finished'
  const path = [];
  const visit = (id) => {
    state.set(id, 'active');
    path.push(id);
    for (const next of graph.get(id) ?? []) {
      if (state.get(next) === 'active') cycles.push([...path.slice(path.indexOf(next)), next]);
      else if (!state.has(next)) visit(next);
    }
    path.pop();
    state.set(id, 'finished');
  };
  for (const id of graph.keys()) if (!state.has(id)) visit(id);
  return cycles;
}

export function emptyProgress() {
  return { steps: {}, skipped: {}, updatedAt: null };
}

const allSittings = (content) => list(content?.stages).flatMap((st) => list(st.sittings));
const has = (obj, key) => isObj(obj) && Object.hasOwn(obj, key);

const isSkipped = (s, progress) => s.skippable === true && has(progress?.skipped, s.id);
const isDone = (s, progress) => list(s.steps).every((st) => has(progress?.steps, st.id));

export function sittingState(sitting, content, progress) {
  if (isSkipped(sitting, progress)) return 'skipped';
  if (isDone(sitting, progress)) return 'done';
  const byId = new Map(allSittings(content).map((s) => [s.id, s]));
  const blocked = list(sitting.waitsOn).some((id) => {
    const dep = byId.get(id);
    // A dangling dependency cannot be satisfied or checked, so it never blocks.
    return dep && !isSkipped(dep, progress) && !isDone(dep, progress);
  });
  return blocked ? 'waiting' : 'open';
}

export function nextSitting(content, progress) {
  const s = allSittings(content).find(
    (x) => !x.alongside && sittingState(x, content, progress) === 'open',
  );
  return s ? s.id : null;
}

export function alongside(content, progress) {
  return allSittings(content)
    .filter((x) => x.alongside && sittingState(x, content, progress) === 'open')
    .map((x) => x.id);
}

export function summary(content, progress) {
  let done = 0;
  let total = 0;
  const stages = list(content?.stages).map((stage) => {
    let doneSittings = 0;
    const ss = list(stage.sittings);
    for (const s of ss) {
      if (isSkipped(s, progress)) {
        doneSittings += 1;
        continue;
      }
      const ticked = list(s.steps).filter((st) => has(progress?.steps, st.id)).length;
      total += list(s.steps).length;
      done += ticked;
      if (isDone(s, progress)) doneSittings += 1;
    }
    return { id: stage.id, title: stage.title, doneSittings, totalSittings: ss.length };
  });
  return { done, total, stages };
}

export function knownStep(content, id) {
  return allSittings(content).some((s) => list(s.steps).some((st) => st.id === id));
}

export function skippableSitting(content, id) {
  return allSittings(content).some((s) => s.id === id && s.skippable === true);
}

// "Not this one today" offers this many open sittings, then Browse all.
export const PICKS = 5;

// The suggested sitting: the main line first, then anything alongside.
export const suggested = (content, progress) => nextSitting(content, progress) ?? alongside(content, progress)[0] ?? null;

// The first PICKS open sittings after `current`, in content order.
export function picks(ids, stateOf, current) {
  return ids.filter((id) => id !== current && stateOf(id) === 'open').slice(0, PICKS);
}

// What the page script needs to apply the state rules in content.mjs and
// estimate time left: the shape of every sitting, and none of the words.
export function skeleton(content) {
  return {
    stages: list(content?.stages).map((st) => ({
      id: st.id,
      sittings: list(st.sittings).map((s) => ({
        id: s.id,
        stage: st.id,
        minutes: Number.isInteger(s.minutes) ? s.minutes : 0,
        alongside: s.alongside === true,
        skippable: s.skippable === true,
        waitsOn: list(s.waitsOn),
        steps: list(s.steps).map((x) => ({ id: x.id })),
      })),
    })),
  };
}
