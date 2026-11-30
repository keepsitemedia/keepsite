import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  stageTasks, planPositions, placePhrase, taskFacts, stageFacts, waitingOn,
  joinTitles, stateWords, waitSentence, roleLabel, overallLine, planCount, stopCount, runLine, fitCountLabel, fitHeading, bandLabel, taskTime, stageNow,
} from './plan.mjs';

const sk = {
  stages: [
    { id: 'a', sittings: [
      { id: 'a1', alongside: false, waitsOn: [] },
      { id: 'a2', alongside: true, waitsOn: [] },
      { id: 'a3', alongside: false, waitsOn: [] },
    ] },
    { id: 'b', sittings: [
      { id: 'b1', alongside: false, waitsOn: ['a1', 'a3'] },
    ] },
  ],
};

test('a stage lists its main-line tasks first, then the ones for any time', () => {
  assert.deepEqual(stageTasks(sk.stages[0]), ['a1', 'a3', 'a2']);
  assert.deepEqual(stageTasks({}), []);
});

test('each task knows its stage and its place in that stage, counted from one', () => {
  const at = planPositions(sk);
  assert.deepEqual(at.get('a1'), { stage: 1, stages: 2, task: 1, tasks: 3 });
  assert.deepEqual(at.get('a2'), { stage: 1, stages: 2, task: 3, tasks: 3 });
  assert.deepEqual(at.get('a3'), { stage: 1, stages: 2, task: 2, tasks: 3 });
  assert.deepEqual(at.get('b1'), { stage: 2, stages: 2, task: 1, tasks: 1 });
  assert.equal(planPositions(null).size, 0);
});

test('the place reads as part of a sentence', () => {
  assert.equal(placePhrase('Home page'), 'On your Home page');
  assert.equal(placePhrase('Whole site'), 'Across your whole site');
  assert.equal(placePhrase('whole site'), 'Across your whole site');
  assert.equal(placePhrase('Your computer'), 'On your computer');
  assert.equal(placePhrase('Off your site'), 'Off your site');
  assert.equal(placePhrase('on Instagram'), 'On Instagram');
  assert.equal(placePhrase(''), '');
  assert.equal(placePhrase(null), '');
});

test('the task line says where, how long and how many steps', () => {
  assert.equal(taskFacts({ where: 'Home page', minutes: 15, steps: 5 }), 'On your Home page. About 15 minutes, 5 steps.');
  assert.equal(taskFacts({ where: 'Whole site', minutes: 5, steps: 1 }), 'Across your whole site. About 5 minutes, 1 step.');
  assert.equal(taskFacts({ where: null, minutes: 30, steps: 2 }), 'About 30 minutes, 2 steps.');
});

test('the stage line says which stage of how many, and which task of the stage', () => {
  assert.equal(
    stageFacts({ stage: 1, stages: 5, title: 'Cleanup sprint', task: 3, tasks: 21 }),
    'Stage 1 of 5, Cleanup sprint. Task 3 of 21 in this stage.',
  );
  assert.equal(
    stageFacts({ stage: 2, stages: 5, title: 'Tracking', task: 6, tasks: 6, anyTime: true }),
    'Stage 2 of 5, Tracking. Task 6 of 6 in this stage, and you can do it any time.',
  );
});

test('a task waits on what it names that is neither done nor skipped', () => {
  const states = { a1: 'done', a3: 'open', a2: 'skipped' };
  const stateOf = (id) => states[id];
  assert.deepEqual(waitingOn(sk.stages[1].sittings[0], stateOf), ['a3']);
  assert.deepEqual(waitingOn({ waitsOn: ['a2', 'gone'] }, stateOf), [], 'a skipped or missing one never blocks');
  assert.deepEqual(waitingOn({}, stateOf), []);
});

test('titles join as a list in a sentence', () => {
  assert.equal(joinTitles([]), '');
  assert.equal(joinTitles(['A']), '“A”');
  assert.equal(joinTitles(['A', 'B']), '“A” and “B”');
  assert.equal(joinTitles(['A', 'B', 'C']), '“A”, “B” and “C”');
});

test('a task state reads as words', () => {
  assert.equal(stateWords('done'), 'Done');
  assert.equal(stateWords('skipped'), 'Skipped');
  assert.equal(stateWords('open', { suggested: true }), 'Do this now');
  assert.equal(stateWords('open', { anyTime: true }), 'Open, any time');
  assert.equal(stateWords('open', {}), 'Open');
  assert.equal(stateWords('waiting', { waitingOn: ['Verify your listing'] }), 'Waiting on “Verify your listing”');
  assert.equal(stateWords('waiting', {}), 'Waiting');
});

test('a waiting task says why and what to do', () => {
  assert.equal(
    waitSentence(['Verify your listing'], 'Google sends a code by post.'),
    'Google sends a code by post. Finish “Verify your listing” first, then this one opens.',
  );
  assert.equal(waitSentence(['A', 'B'], ''), 'Finish “A” and “B” first, then this one opens.');
  assert.equal(waitSentence([], 'Waits on Google.'), 'Waits on Google.');
});

test('the label above a task says why it is the one on screen', () => {
  assert.equal(roleLabel('open', true), 'Do this now');
  assert.equal(roleLabel('open', false), 'You chose this task');
  assert.equal(roleLabel('done', false), 'This task is done');
  assert.equal(roleLabel('skipped', false), 'You skipped this task');
});

test('the overall line counts tasks, not steps', () => {
  assert.equal(overallLine(0, 142), 'Everything: 0 of 142 tasks done');
  assert.equal(overallLine(1, 1), 'Everything: 1 of 1 task done');
});

test('the plan count says what is shown', () => {
  assert.equal(planCount({ shown: 142, total: 142, stages: 5, filtered: false }), '142 tasks in 5 stages');
  assert.equal(planCount({ shown: 1, total: 1, stages: 1, filtered: false }), '1 task in 1 stage');
  assert.equal(planCount({ shown: 3, total: 142, filtered: true }), '3 of 142 tasks match');
  assert.equal(planCount({ shown: 1, total: 142, filtered: true }), '1 of 142 tasks matches');
  assert.equal(planCount({ shown: 142, total: 142, filtered: false, shortest: true }), '142 tasks, shortest first');
  assert.equal(planCount({ shown: 3, total: 142, filtered: true, shortest: true }), '3 of 142 tasks match, shortest first');
});

test('a stage in the plan says how many of its tasks are done', () => {
  assert.equal(stopCount(0, 21), '0 of 21 done');
  assert.equal(stopCount(3, 6), '3 of 6 done');
  assert.equal(stopCount(6, 6), 'All 6 done');
  assert.equal(stopCount(1, 1), 'Done');
});

test('the in-order line offers working in order instead, or nothing', () => {
  assert.equal(runLine(30, ['Footer and menu', 'Verify your listing']), 'Or work in order: in 30 minutes you could finish the next 2 tasks, “Footer and menu” and “Verify your listing”.');
  assert.equal(runLine(15, ['Footer and menu']), 'Or work in order: in 15 minutes you could finish the next task, “Footer and menu”.');
  assert.equal(runLine(5, []), '');
});

test('a band reads in words, its first as a ceiling', () => {
  assert.equal(bandLabel({ min: 1, max: 5 }), '5 minutes or less');
  assert.equal(bandLabel({ min: 6, max: 15 }), '6 to 15 minutes');
  assert.equal(bandLabel({ min: 31, max: 45 }), '31 to 45 minutes');
});

test('a time button says how many tasks fit', () => {
  assert.equal(fitCountLabel(0), 'no tasks');
  assert.equal(fitCountLabel(1), '1 task');
  assert.equal(fitCountLabel(35), '35 tasks');
});

test('the list heading names the band', () => {
  assert.equal(fitHeading({ min: 6, max: 15 }), 'Tasks that take 6 to 15 minutes');
  assert.equal(fitHeading({ min: 1, max: 5 }), 'Tasks that take 5 minutes or less');
});

test('a task shows one time: its estimate untouched, the minutes left once begun', () => {
  assert.equal(taskTime(30, 30), '30 minutes');
  assert.equal(taskTime(30, 10), '10 minutes left');
  assert.equal(taskTime(15, 1), '1 minute left');
  assert.equal(taskTime(30, 0), '30 minutes', 'a finished task keeps its estimate beside its state');
});

test('the phone names the stage she is in, in one line', () => {
  assert.equal(stageNow({ stage: 1, stages: 4, title: 'Cleanup sprint', done: 0, total: 2 }), 'Stage 1 of 4: Cleanup sprint, 0 of 2 done');
  assert.equal(stageNow({ stage: 2, stages: 4, title: 'Listings', done: 2, total: 2 }), 'Stage 2 of 4: Listings, all 2 done');
});

test('once a task is begun its line drops the time, which the tally carries', () => {
  assert.equal(taskFacts({ where: 'Whole site', minutes: 15, steps: 5, begun: true }), 'Across your whole site. 5 steps.');
  assert.equal(taskFacts({ where: null, minutes: 15, steps: 1, begun: true }), '1 step.');
  assert.equal(taskFacts({ where: 'Home page', minutes: 15, steps: 5, begun: false }), 'On your Home page. About 15 minutes, 5 steps.');
});
