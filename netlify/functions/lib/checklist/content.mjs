export const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);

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

  if (typeof doc.helpEmail !== 'string' || !doc.helpEmail.includes('@')) {
    errors.push('helpEmail: must contain @');
  }
  list(doc.sharedLinks).forEach((l, i) => {
    if (!isObj(l) || typeof l.url !== 'string' || !l.url.startsWith('https://')) {
      errors.push(`sharedLinks[${i}]: url must start with https://`);
    }
  });
  for (const key of ['reference', 'habits']) {
    list(doc[key]).forEach((x, i) => claim(isObj(x) ? x.id : undefined, `${key}[${i}]`));
  }

  if (!Array.isArray(doc.stages) || doc.stages.length === 0) {
    errors.push('stages: must be a non-empty array');
  }
  const sittingIds = new Set();
  const sittings = [];
  list(doc.stages).forEach((stage, i) => {
    if (!isObj(stage)) return errors.push(`stages[${i}]: not an object`);
    claim(stage.id, `stages[${i}]`);
    if (!Array.isArray(stage.sittings)) errors.push(`${stage.id ?? `stages[${i}]`}: sittings must be an array`);
    list(stage.sittings).forEach((s, j) => {
      const where = `stages[${i}].sittings[${j}]`;
      if (!isObj(s)) return errors.push(`${where}: not an object`);
      claim(s.id, where);
      if (typeof s.id === 'string') sittingIds.add(s.id);
      sittings.push([s, s.id ?? where]);
    });
  });

  for (const [s, name] of sittings) {
    if (!Number.isInteger(s.minutes) || s.minutes < 5 || s.minutes > 45) {
      errors.push(`${name}: minutes must be an integer from 5 to 45`);
    }
    if (!Array.isArray(s.steps) || s.steps.length === 0) {
      errors.push(`${name}: needs at least one step`);
    }
    list(s.steps).forEach((st, k) => claim(isObj(st) ? st.id : undefined, `${name}.steps[${k}]`));
    const waits = list(s.waitsOn);
    for (const w of waits) {
      if (!sittingIds.has(w)) errors.push(`${name}: waitsOn names unknown sitting ${JSON.stringify(w)}`);
    }
    if (waits.length > 0 && (typeof s.waitsNote !== 'string' || s.waitsNote === '')) {
      errors.push(`${name}: waitsOn needs a waitsNote`);
    }
  }
  return errors;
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
