import { test } from 'node:test';
import assert from 'node:assert/strict';
import sample from './fixtures/sample.json' with { type: 'json' };
import {
  validateContent, emptyProgress, sittingState, nextSitting, alongside,
  summary, knownStep, skippableSitting, suggested, picks, skeleton, PICKS,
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

test('where, kind and skipLabel are accepted when valid', () => {
  const c = clone();
  const s = c.stages[1].sittings[0];
  Object.assign(s, { where: 'Google profile', kind: 'Listings', skipLabel: 'I have no listing' });
  assert.deepEqual(validateContent(c), []);
  c.stages[0].sittings[0].where = 'x'.repeat(40);
  c.stages[0].sittings[0].kind = 'y'.repeat(40);
  s.skipLabel = 'z'.repeat(60);
  assert.deepEqual(validateContent(c), []);
});

test('skipLabel without skippable is an error naming the sitting', () => {
  const c = clone();
  c.stages[0].sittings[0].skipLabel = 'Not for me';
  const e = validateContent(c);
  assert.equal(e.length, 1);
  assert.match(e[0], /si-first.*skipLabel/);
});

test('empty, over-long or non-string where, kind and skipLabel are errors', () => {
  const cases = [['where', ''], ['where', 'x'.repeat(41)], ['where', 7], ['kind', ''], ['kind', 'x'.repeat(41)], ['kind', null], ['skipLabel', ''], ['skipLabel', 'x'.repeat(61)]];
  for (const [key, value] of cases) {
    const c = clone();
    c.stages[1].sittings[0][key] = value;
    const e = validateContent(c);
    assert.equal(e.length, 1, `${key}=${JSON.stringify(value)}`);
    assert.match(e[0], new RegExp(`si-verify.*${key}`));
  }
});

test('a list key that is present but not an array is an error', () => {
  const set = {
    sharedLinks: (c) => { c.sharedLinks = 'x'; },
    reference: (c) => { c.reference = {}; },
    habits: (c) => { c.habits = 'x'; },
    stages: (c) => { c.stages = {}; },
    sittings: (c) => { c.stages[0].sittings = 'x'; },
    steps: (c) => { c.stages[0].sittings[0].steps = {}; },
    waitsOn: (c) => { c.stages[1].sittings[1].waitsOn = 'si-verify'; },
    haveReady: (c) => { c.stages[0].sittings[0].haveReady = 'Your portal URL'; },
  };
  for (const [key, change] of Object.entries(set)) {
    const c = clone();
    change(c);
    const e = validateContent(c);
    assert.ok(e.some((m) => m.includes(key) && /must be an array/.test(m)), `${key}: ${e.join('; ')}`);
  }
});

test('a missing optional list is still fine', () => {
  const c = clone();
  delete c.sharedLinks; delete c.reference; delete c.habits;
  delete c.stages[0].sittings[0].haveReady;
  assert.deepEqual(validateContent(c), []);
});

test('waitsOn naming its own sitting is an error naming it', () => {
  const c = clone();
  c.stages[1].sittings[1].waitsOn = ['si-hours'];
  const e = validateContent(c);
  assert.equal(e.length, 1);
  assert.match(e[0], /si-hours/);
});

test('a waitsOn cycle is one error naming every sitting in it', () => {
  const c = clone();
  c.stages[1].sittings[0].waitsOn = ['si-review'];
  c.stages[1].sittings[0].waitsNote = 'Waits for the read-through.';
  c.stages[2].sittings[0].waitsOn = ['si-hours'];
  c.stages[2].sittings[0].waitsNote = 'Waits for the hours.';
  const e = validateContent(c);
  assert.equal(e.length, 1, e.join('; '));
  for (const id of ['si-verify', 'si-hours', 'si-review']) assert.match(e[0], new RegExp(id));
  assert.doesNotMatch(e[0], /si-first/);
});

test('suggested is the next main-line sitting, then an alongside one', () => {
  assert.equal(suggested(sample, emptyProgress()), 'si-first');
  const mainDone = tick(sample, sittings(sample).filter((s) => !s.alongside).map((s) => s.id));
  assert.equal(suggested(sample, mainDone), 'si-photos');
  assert.equal(suggested(sample, tick(sample, sittings(sample).map((s) => s.id))), null);
});

test('picks offers at most five open sittings in content order, never the current one', () => {
  const ids = sittings(sample).map((s) => s.id);
  const state = (id) => sittingState(sittings(sample).find((s) => s.id === id), sample, emptyProgress());
  const got = picks(ids, state, 'si-first');
  assert.equal(PICKS, 5);
  assert.deepEqual(got, ['si-photos', 'si-verify', 'si-review', 'si-announce', 'si-extra-1']);
  assert.ok(!got.includes('si-hours'), 'a waiting sitting is not offered');
  assert.deepEqual(picks(['a', 'b'], () => 'done', null), []);
});

test('the skeleton carries no words and gives the same states and next sitting', () => {
  const sk = skeleton(sample);
  const text = JSON.stringify(sk);
  for (const s of sittings(sample)) {
    assert.ok(!text.includes(s.title), s.title);
    for (const st of s.steps) assert.ok(!text.includes(st.text), st.id);
  }
  const progresses = [
    emptyProgress(),
    tick(sample, ['si-first']),
    skip(tick(sample, ['si-first', 'si-photos']), 'si-verify'),
    tick(sample, sittings(sample).filter((s) => !s.alongside).map((s) => s.id)),
  ];
  const skSittings = sk.stages.flatMap((st) => st.sittings);
  for (const p of progresses) {
    assert.equal(nextSitting(sk, p), nextSitting(sample, p));
    assert.deepEqual(alongside(sk, p), alongside(sample, p));
    assert.deepEqual(skSittings.map((s) => sittingState(s, sk, p)), sittings(sample).map((s) => sittingState(s, sample, p)));
  }
  assert.equal(skSittings[0].stage, 'st-cleanup');
  assert.deepEqual(skSittings.map((s) => s.minutes), sittings(sample).map((s) => s.minutes));
});

test('a stage summary is optional, and one line of plain text when given', () => {
  const c = clone();
  delete c.stages[0].summary;
  assert.deepEqual(validateContent(c), []);
  c.stages[0].summary = 'Fix the small things that show on every page.';
  assert.deepEqual(validateContent(c), []);
  c.stages[0].summary = 'x'.repeat(140);
  assert.deepEqual(validateContent(c), []);
});

test('an empty, over-long, multi-line, marked-up or non-string summary is an error naming the stage', () => {
  for (const bad of ['', '   ', 'x'.repeat(141), 'One line.\nTwo lines.', 'A <b>bold</b> stage.', 42, null]) {
    const c = clone();
    c.stages[1].summary = bad;
    const e = validateContent(c);
    assert.equal(e.length, 1, JSON.stringify(bad));
    assert.match(e[0], /st-listings: summary/);
  }
});
