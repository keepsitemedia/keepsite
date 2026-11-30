// The checklist's keyboard shortcuts: a key and where she is, to an action
// or null. Runs in the browser as well as under node --test, so it imports
// nothing and never looks at the DOM; the page says where focus is.
//
// ctx.focus: 'typing' (a text field, select or editable), 'step' (a step's
// box), 'control' (a button, link or summary), 'scroller' (a table or code
// block that scrolls with the arrows), or 'none'.

/** What the ? sheet lists, in the order it lists them. */
export const KEYS = [
  { keys: ['j', '↓'], label: 'Next step', action: 'step-next' },
  { keys: ['k', '↑'], label: 'Previous step', action: 'step-prev' },
  { keys: ['x', 'Space'], label: 'Tick or untick the step', action: 'tick' },
  { keys: ['n'], label: 'Next sitting', action: 'sitting-next' },
  { keys: ['p'], label: 'Previous sitting', action: 'sitting-prev' },
  { keys: ['/'], label: 'Search', action: 'search' },
  { keys: ['b'], label: 'Browse all', action: 'browse' },
  { keys: ['r'], label: 'Reference', action: 'reference' },
  { keys: ['?'], label: 'This list', action: 'sheet' },
  { keys: ['Esc'], label: 'Close what is open', action: 'close' },
];

const LETTERS = { j: 'step-next', k: 'step-prev', x: 'tick', n: 'sitting-next', p: 'sitting-prev', b: 'browse', r: 'reference' };
const SITTING = new Set(['step-next', 'step-prev', 'tick', 'sitting-next', 'sitting-prev']);
const ARROWS = { ArrowDown: 'step-next', ArrowUp: 'step-prev' };

export function keyAction(ev, ctx) {
  if (ev.isComposing || ev.key === 'Process' || ev.keyCode === 229) return null;
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return null;

  if (ev.key === 'Escape') {
    if (ctx.sheet) return 'close-sheet';
    if (ctx.help) return 'close-help';
    if (ctx.browse) return 'close-browse';
    if (ctx.dock) return 'close-dock';
    return null;
  }
  if (ctx.focus === 'typing' || ctx.sheet) return null;
  if (ev.key === '?') return 'sheet';
  if (ev.key === '/') return 'search';

  let action = null;
  if (ev.key in ARROWS) {
    // On a button the arrows mean nothing to it but scroll the page; in a
    // table or code block they scroll that. Only from a step or from
    // nowhere do they move between steps.
    if (ctx.focus === 'none' || ctx.focus === 'step') action = ARROWS[ev.key];
  } else if (ev.key === ' ') {
    // A focused box or button answers Space itself.
    if (ctx.focus === 'none') action = 'tick';
  } else if (ev.key.length === 1 && !ev.shiftKey) {
    // Caps lock sends a capital without shift; that is still the letter.
    action = LETTERS[ev.key.toLowerCase()] ?? null;
  }
  if (action && SITTING.has(action) && (ctx.browse || !ctx.sitting)) return null;
  return action;
}
