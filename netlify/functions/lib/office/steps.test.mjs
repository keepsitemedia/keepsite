import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STEPS, findStep, stepTasks, withoutStepTasks } from './steps.mjs';

const NOW = new Date('2026-11-04T18:00:00Z');
const make = (id, existing = []) => stepTasks(findStep(id), { slug: 'acme', existing, today: '2026-11-04', now: NOW });

test('a questionnaire step waits on its form and dates from today', () => {
  const [t] = make('discovery');
  assert.equal(t.title, 'Discovery questionnaire back');
  assert.equal(t.questionnaire, 'discovery');
  assert.equal(t.due, '2026-11-11');
  assert.equal(t.step, 'discovery');
  assert.equal(t.stage, null);
  assert.equal(t.done, false);
});

test('the research step points at the Research tab', () => {
  const [t] = make('research');
  assert.equal(t.tab, 'research');
  assert.equal(t.questionnaire, null);
});

test('a task the client already has is not added twice', () => {
  const tasks = make('post-demo', [{ title: 'Brand questionnaire back' }]);
  assert.deepEqual(tasks.map((t) => t.title), ['Build questionnaire back']);
});

test('entering a stage skips only tasks a step already created', () => {
  const stage = [{ title: 'Brand questionnaire back' }, { title: 'Stage check-in' }];
  const existing = [{ title: 'Brand questionnaire back', step: 'post-demo' }, { title: 'Stage check-in', stage: 'layouts' }];
  assert.deepEqual(withoutStepTasks(stage, existing).map((t) => t.title), ['Stage check-in']);
});

test('every step has a unique id and at least one task', () => {
  assert.equal(new Set(STEPS.map((s) => s.id)).size, STEPS.length);
  for (const s of STEPS) assert.ok(s.tasks.length, s.id);
});
