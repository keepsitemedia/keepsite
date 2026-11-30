// Steps let the admin add work to one client's checklist at any time, without
// moving the client through a stage. A step task carries the same questionnaire
// and tab fields as a pipeline task, so closing and reminders work the same way.
import seed from '../../../../src/data/office/steps.json' with { type: 'json' };
import { addDays } from './dates.mjs';
import { newTask } from './tasks.mjs';

export const STEPS = seed;
export const findStep = (id) => STEPS.find((step) => step.id === id);

// Matching on title makes a double-clicked step add nothing the second time.
export function stepTasks(step, { slug, existing, today, now = new Date() }) {
  const taken = new Set(existing.map((t) => t.title));
  return step.tasks.filter((t) => !taken.has(t.title)).map((t) => {
    const { task } = newTask({ slug, title: t.title, due: addDays(today, t.due) }, now);
    return { ...task, step: step.id, questionnaire: t.questionnaire ?? null, tab: t.tab ?? null };
  });
}

// A step run early already covers the same task in a later stage. Without this,
// entering that stage creates a second copy, and a submitted form closes only one.
export function withoutStepTasks(tasks, existing) {
  const taken = new Set(existing.filter((t) => t.step).map((t) => t.title));
  return tasks.filter((t) => !taken.has(t.title));
}
