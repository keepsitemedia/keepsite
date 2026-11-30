import { test } from 'node:test';
import assert from 'node:assert/strict';
import sample from './fixtures/sample.json' with { type: 'json' };
import {
  validateContent, emptyProgress, sittingState, nextSitting, alongside,
  summary, knownStep, skippableSitting,
} from './content.mjs';

const clone = () => structuredClone(sample);
const sittings = (c) => c.stages.flatMap((s) => s.sittings);
const tick = (c, ids) => {
  const p = emptyProgress();
  for (const s of sittings(c)) for (const st of s.steps) if (ids.includes(s.id)) p.steps[st.id] = { at: 't' };
  return p;
};
const skip = (p, id) => ({ ...p, skipped: { ...p.skipped, [id]: { at: 't' } } });

test('fixture is valid', () => assert.deepEqual(validateContent(sample), []));

test('duplicate id is reported once and names the id', () => {
  const c = clone();
  c.stages[0].sittings[1].id = 'si-first';
  const e = validateContent(c);
  assert.equal(e.length, 1);
  assert.match(e[0], /si-first/);
});

test('bad minutes is reported once and names the sitting', () => {
  const c = clone();
  c.stages[0].sittings[0].minutes = 3;
  const e = validateContent(c);
  assert.equal(e.length, 1);
  assert.match(e[0], /si-first/);
});

test('empty sitting is reported once and names the sitting', () => {
  const c = clone();
  c.stages[2].sittings[1].steps = [];
  const e = validateContent(c);
  assert.equal(e.length, 1);
  assert.match(e[0], /si-announce/);
});

test('dangling waitsOn is reported once and names the missing id', () => {
  const c = clone();
  c.stages[1].sittings[1].waitsOn = ['si-nope'];
  const e = validateContent(c);
  assert.equal(e.length, 1);
  assert.match(e[0], /si-nope/);
});

test('waitsOn without waitsNote, bad email and http link are each reported', () => {
  const c = clone();
  delete c.stages[1].sittings[1].waitsNote;
  assert.match(validateContent(c).join(), /si-hours/);
  const d = clone();
  d.helpEmail = 'nobody';
  assert.match(validateContent(d).join(), /helpEmail/);
  const l = clone();
  l.sharedLinks[0].url = 'http://example.com';
  assert.match(validateContent(l).join(), /sharedLinks/);
});

test('bad id format is reported', () => {
  const c = clone();
  c.stages[0].sittings[0].steps[0].id = 'Bad Id';
  assert.match(validateContent(c).join(), /Bad Id/);
});

test('malformed input returns errors instead of throwing', () => {
  for (const bad of [null, undefined, 'x', 7, [], {}, { stages: 'no' }, { stages: [null] }, { stages: [{ sittings: [{ steps: 'x' }] }] }]) {
    const e = validateContent(bad);
    assert.ok(Array.isArray(e) && e.length > 0);
  }
});

test('next sitting is the first open one in order', () => assert.equal(nextSitting(sample, emptyProgress()), 'si-first'));

test('an alongside sitting is never next up but is listed', () => {
  const c = clone();
  c.stages[0].sittings[0].alongside = true;
  c.stages[0].sittings[1].alongside = false;
  assert.equal(nextSitting(c, emptyProgress()), 'si-photos');
  assert.deepEqual(alongside(sample, emptyProgress()), ['si-photos']);
  assert.equal(nextSitting(sample, tick(sample, ['si-first'])), 'si-verify');
  assert.deepEqual(alongside(sample, tick(sample, ['si-photos'])), []);
});

test('a waiting sitting is passed over until what it waits on is done or skipped', () => {
  const upTo = ['si-first', 'si-photos'];
  const p = tick(sample, upTo);
  assert.equal(sittingState(sittings(sample)[3], sample, p), 'waiting');
  assert.equal(nextSitting(sample, p), 'si-verify');
  const done = tick(sample, [...upTo, 'si-verify']);
  assert.equal(sittingState(sittings(sample)[3], sample, done), 'open');
  assert.equal(nextSitting(sample, done), 'si-hours');
  const skipped = skip(p, 'si-verify');
  assert.equal(sittingState(sittings(sample)[3], sample, skipped), 'open');
  assert.equal(nextSitting(sample, skipped), 'si-hours');
});

test('a waiting sitting is skipped over when later work is open', () => {
  const p = tick(sample, ['si-first', 'si-photos']);
  const c = clone();
  c.stages[1].sittings.reverse();
  assert.equal(nextSitting(c, p), 'si-verify');
});

test('skipping a sitting finishes it and removes its steps from the totals', () => {
  const before = summary(sample, emptyProgress());
  const p = skip(emptyProgress(), 'si-verify');
  const after = summary(sample, p);
  assert.equal(sittingState(sittings(sample)[2], sample, p), 'skipped');
  assert.equal(after.total, before.total - 2);
  assert.equal(after.done, 0);
  const stage = after.stages.find((s) => s.id === 'st-listings');
  assert.equal(stage.doneSittings, 1);
  assert.equal(stage.totalSittings, 2);
});

test('skipped wins over done; skip on a non-skippable sitting is ignored', () => {
  const both = skip(tick(sample, ['si-verify']), 'si-verify');
  assert.equal(sittingState(sittings(sample)[2], sample, both), 'skipped');
  const p = skip(emptyProgress(), 'si-first');
  assert.equal(sittingState(sittings(sample)[0], sample, p), 'open');
  assert.equal(summary(sample, p).total, summary(sample, emptyProgress()).total);
});

test('progress for a step that left the content is ignored', () => {
  const p = { ...emptyProgress(), steps: { 'gone-step': { at: 'x' } } };
  assert.equal(summary(sample, p).done, 0);
});

test('skipped entry for an unknown sitting is ignored', () => {
  const p = skip(emptyProgress(), 'si-gone');
  assert.deepEqual(summary(sample, p), summary(sample, emptyProgress()));
});

test('all done: nextSitting is null and done equals total', () => {
  const p = tick(sample, sittings(sample).map((s) => s.id));
  const s = summary(sample, p);
  assert.equal(nextSitting(sample, p), null);
  assert.deepEqual(alongside(sample, p), []);
  assert.equal(s.done, s.total);
  assert.ok(s.total > 0);
  for (const st of s.stages) assert.equal(st.doneSittings, st.totalSittings);
});

test('knownStep and skippableSitting look ids up in the content', () => {
  assert.equal(knownStep(sample, 's-footer'), true);
  assert.equal(knownStep(sample, 'gone-step'), false);
  assert.equal(skippableSitting(sample, 'si-verify'), true);
  assert.equal(skippableSitting(sample, 'si-first'), false);
  assert.equal(skippableSitting(sample, 'si-gone'), false);
});

test('emptyProgress returns a fresh document each call', () => {
  assert.deepEqual(emptyProgress(), { steps: {}, skipped: {}, updatedAt: null });
  assert.notEqual(emptyProgress().steps, emptyProgress().steps);
});
