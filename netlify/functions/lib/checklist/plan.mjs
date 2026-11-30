// How the page explains itself: where a task sits in the plan, and the
// plain sentences that say so. Runs in the browser as well as under
// node --test, so it imports nothing but its sibling rules.
//
// In everything she reads a sitting is a task, its boxes are steps, and a
// group of tasks is a stage. Code keeps the word sitting.
import { minutesLabel } from './estimate.mjs';

const list = (v) => (Array.isArray(v) ? v : []);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** A stage's tasks in the order the plan lists them: the main line, then any time. */
export function stageTasks(stage) {
  const all = list(stage?.sittings);
  return [...all.filter((s) => !s.alongside), ...all.filter((s) => s.alongside)].map((s) => s.id);
}

/** Every task's stage and its place in that stage, counted from one. */
export function planPositions(skeleton) {
  const stages = list(skeleton?.stages);
  const at = new Map();
  stages.forEach((st, i) => {
    const ids = stageTasks(st);
    ids.forEach((id, j) => at.set(id, { stage: i + 1, stages: stages.length, task: j + 1, tasks: ids.length }));
  });
  return at;
}

const LEADS = /^(on|in|off|across|at|from|inside|outside|around)\b/i;

/** A task's `where`, ready to start a sentence: "On your Home page". */
export function placePhrase(where) {
  const w = typeof where === 'string' ? where.trim() : '';
  if (!w) return '';
  if (/^whole site$/i.test(w)) return 'Across your whole site';
  if (LEADS.test(w)) return w[0].toUpperCase() + w.slice(1);
  return `On your ${w.replace(/^your\s+/i, '')}`;
}

/**
 * "On your Home page. About 15 minutes, 5 steps." Once begun the time
 * goes, so the head shows one time: the tally's minutes left.
 */
export function taskFacts({ where, minutes, steps, begun = false }) {
  const place = placePhrase(where);
  const count = plural(steps, 'step', 'steps');
  const size = begun ? `${count}.` : `About ${minutesLabel(minutes)}, ${count}.`;
  return place ? `${place}. ${size}` : size;
}

/** "Stage 1 of 5, Cleanup sprint. Task 3 of 21 in this stage." */
export function stageFacts({ stage, stages, title, task, tasks, anyTime = false }) {
  const tail = anyTime ? ', and you can do it any time.' : '.';
  return `Stage ${stage} of ${stages}, ${title}. Task ${task} of ${tasks} in this stage${tail}`;
}

/**
 * The tasks this one still waits on: those it names that exist and are
 * neither done nor skipped. Matches sittingState in content.mjs, where a
 * missing one never blocks.
 */
export function waitingOn(sitting, stateOf) {
  return list(sitting?.waitsOn).filter((id) => {
    const st = stateOf(id);
    return st !== undefined && st !== 'done' && st !== 'skipped';
  });
}

/** “A”, “B” and “C”. */
export function joinTitles(titles) {
  const q = list(titles).map((t) => `“${t}”`);
  if (q.length <= 1) return q.join('');
  return `${q.slice(0, -1).join(', ')} and ${q.at(-1)}`;
}

/**
 * A task's state as she reads it in the plan.
 * @param {string} state
 * @param {{ suggested?: boolean, anyTime?: boolean, waitingOn?: string[] }} [opts]
 */
export function stateWords(state, { suggested = false, anyTime = false, waitingOn: titles = [] } = {}) {
  if (state === 'done') return 'Done';
  if (state === 'skipped') return 'Skipped';
  if (state === 'waiting') return titles.length ? `Waiting on ${joinTitles(titles)}` : 'Waiting';
  if (suggested) return 'Do this now';
  return anyTime ? 'Open, any time' : 'Open';
}

/** Why a task waits and what to do about it, in a sentence or two. */
export function waitSentence(titles, note) {
  const why = typeof note === 'string' ? note.trim() : '';
  const todo = list(titles).length ? `Finish ${joinTitles(titles)} first, then this one opens.` : '';
  return [why, todo].filter(Boolean).join(' ');
}

/** The label above the task on screen: why it is the one shown. */
export function roleLabel(state, suggested) {
  if (suggested) return 'Do this now';
  if (state === 'done') return 'This task is done';
  if (state === 'skipped') return 'You skipped this task';
  return 'You chose this task';
}

/** The whole job's count, behind its fold. */
export function overallLine(done, total) {
  return `Everything: ${done} of ${plural(total, 'task', 'tasks')} done`;
}

/** The count over the whole plan: its size, or how many tasks a search leaves. */
export function planCount({ shown, total, stages = 0, filtered, shortest = false }) {
  const order = shortest ? ', shortest first' : '';
  if (filtered) return `${shown} of ${total} tasks ${shown === 1 ? 'matches' : 'match'}${order}`;
  if (shortest) return `${plural(total, 'task', 'tasks')}${order}`;
  return `${plural(total, 'task', 'tasks')} in ${plural(stages, 'stage', 'stages')}`;
}

/** A stage's count in the plan: "0 of 21 done", or all of them. */
export function stopCount(done, total) {
  if (total > 0 && done >= total) return total === 1 ? 'Done' : `All ${total} done`;
  return `${done} of ${total} done`;
}

/**
 * What a time buys in plan order, offered as the other way to use it:
 * "Or work in order: in 30 minutes you could finish the next 2 tasks, …".
 */
export function runLine(have, titles) {
  const n = list(titles).length;
  if (n === 0) return '';
  const what = n === 1 ? 'the next task' : `the next ${n} tasks`;
  return `Or work in order: in ${minutesLabel(have)} you could finish ${what}, ${joinTitles(titles)}.`;
}

/** A time band in words: "5 minutes or less", "6 to 15 minutes". */
export const bandLabel = ({ min, max }) => (min <= 1 ? `${minutesLabel(max)} or less` : `${min} to ${minutesLabel(max)}`);

/** Under a time button: how many tasks fit. */
export const fitCountLabel = (n) => (n === 0 ? 'no tasks' : plural(n, 'task', 'tasks'));

/** The side column's list once a time band is picked. */
export const fitHeading = (band) => `Tasks that take ${bandLabel(band)}`;

/**
 * The one time a task shows in any list or head: its estimate until she
 * begins it, then the minutes left, said as such.
 */
export function taskTime(full, left) {
  return left > 0 && left < full ? `${minutesLabel(left)} left` : minutesLabel(full);
}

/** A phone's one line for the plan: "Stage 1 of 4: Cleanup sprint, 0 of 2 done". */
export function stageNow({ stage, stages, title, done, total }) {
  const count = stopCount(done, total);
  return `Stage ${stage} of ${stages}: ${title}, ${count[0].toLowerCase()}${count.slice(1)}`;
}
