// The checklist's keyboard shortcuts: a key and where she is, to an action
// or null. Runs in the browser as well as under node --test, so it imports
// nothing and never looks at the DOM; the page says where focus is.
//
// ctx.focus: 'typing' (a text field, select or editable), 'step' (a step's
// box), 'control' (a button, link or summary), 'scroller' (a table or code
// block that scrolls with the arrows), or 'none' (the page, a heading).
// ctx.shortcuts: false when she has turned the shortcuts off on this
// device; then only Escape is the page's, and every other key is native.

/** What the ? sheet lists, in the order it lists them. */
export const KEYS = [
  { keys: ['j'], label: 'Go to the next step', action: 'step-next' },
  { keys: ['k'], label: 'Go to the previous step', action: 'step-prev' },
  { keys: ['x'], label: 'Tick or untick the step you are on', action: 'tick' },
  { keys: ['n'], label: 'Open the next task', action: 'sitting-next' },
  { keys: ['p'], label: 'Open the previous task', action: 'sitting-prev' },
  { keys: ['/'], label: 'Search the whole plan', action: 'search' },
  { keys: ['b'], label: 'See the whole plan', action: 'browse' },
  { keys: ['r'], label: 'Open the reference', action: 'reference' },
  { keys: ['?'], label: 'Show this list of keys', action: 'sheet' },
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
    if (ctx.menu) return 'close-menu';
    if (ctx.help) return 'close-help';
    if (ctx.browse) return 'close-browse';
    if (ctx.dock) return 'close-dock';
    return null;
  }
  if (ctx.shortcuts === false || ctx.focus === 'typing' || ctx.sheet) return null;
  if (ev.key === '?') return 'sheet';
  if (ev.key === '/') return 'search';

  let action = null;
  if (ev.key in ARROWS) {
    // Anywhere but on a step's box the arrows scroll, as they always do:
    // she may be reading a long paragraph. On a box they move between steps.
    if (ctx.focus === 'step') action = ARROWS[ev.key];
  } else if (ev.key === ' ') {
    // Space is never the page's: on a box it ticks that box natively, and
    // anywhere else it pages down. A Space meant to scroll must never tick
    // a step she has not looked at.
    return null;
  } else if (ev.key.length === 1 && !ev.shiftKey) {
    // Caps lock sends a capital without shift; that is still the letter.
    action = LETTERS[ev.key.toLowerCase()] ?? null;
  }
  if (action && SITTING.has(action) && (ctx.browse || !ctx.sitting)) return null;
  // Browse hides the column the reference docks into.
  if (action === 'reference' && ctx.browse) return null;
  return action;
}
