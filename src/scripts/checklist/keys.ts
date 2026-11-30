// Keyboard shortcuts. keys.mjs decides what a key means; this says where
// focus is, does it, and keeps the ? sheet.
import { keyAction } from '../../../netlify/functions/lib/checklist/keys.mjs';
import { page, one, returnFocus } from './state';
import { moveStep, tickCurrent, goSitting, helpOpen, closeHelp } from './sitting';
import { openBrowse, closeBrowse, focusSearch } from './browse';
import { openDock, closeDock, dockIsOpen } from './beside';
import { recallDevice, rememberDevice } from './memory';
import { moreOpen, closeMore, moreButton } from './road';

type Focus = 'typing' | 'step' | 'control' | 'scroller' | 'none';

const NOT_TYPED = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image']);

function focusKind(el: Element | null): Focus {
  if (!el || el === document.body || el === document.documentElement) return 'none';
  if (el instanceof HTMLInputElement) {
    if (el.type === 'checkbox' && el.dataset.step) return 'step';
    return NOT_TYPED.has(el.type) ? 'control' : 'typing';
  }
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable) return 'typing';
  if (el.matches('button, a[href], summary, [role="button"], dialog')) return 'control';
  if (el.matches('pre')) return 'scroller';
  return 'none';
}

let sheet: HTMLDialogElement;
// On unless she turned them off on this device (WCAG 2.1.4: a speech-input
// user's dictated words must not fire single-letter shortcuts).
let shortcuts = true;

let sheetOpener: HTMLElement | null = null;

function openSheet() {
  if (sheet.open) return;
  sheetOpener = document.activeElement as HTMLElement | null;
  sheet.showModal();
}

// The browser hands focus back to the opener, but a tool folded behind
// More is hidden by now: More is where she was.
function sheetClosed() {
  const from = sheetOpener;
  sheetOpener = null;
  if (from?.closest('[data-tools]') && from.getClientRects().length === 0) moreButton()?.focus();
  else returnFocus(from);
}

export function initKeys() {
  sheet = one<HTMLDialogElement>('[data-sheet]')!;
  shortcuts = recallDevice<boolean>('shortcuts') !== false;
  const toggle = one<HTMLInputElement>('[data-shortcuts]', sheet);
  if (toggle) {
    toggle.checked = shortcuts;
    toggle.addEventListener('change', () => {
      shortcuts = toggle.checked;
      rememberDevice('shortcuts', shortcuts);
    });
  }
  sheet.addEventListener('close', sheetClosed);
  // A click on the backdrop closes the sheet, as Escape does.
  sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });

  document.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-sheet-open]');
    if (btn) openSheet();
  });

  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;
    const action = keyAction(e, {
      focus: focusKind(document.activeElement),
      shortcuts,
      sheet: sheet.open,
      menu: moreOpen(),
      help: helpOpen(),
      browse: page.browseOpen,
      dock: dockIsOpen(),
      sitting: page.current !== null,
    });
    if (!action) return;
    // In a search field Escape would also clear the words she typed, and
    // Space or an arrow would scroll the page.
    e.preventDefault();
    switch (action) {
      case 'close-sheet': sheet.close(); break;
      case 'close-menu': closeMore(true); break;
      case 'close-help': closeHelp(true); break;
      case 'close-browse': closeBrowse(); break;
      case 'close-dock': closeDock(); break;
      case 'sheet': openSheet(); break;
      case 'search': focusSearch(); break;
      case 'browse': if (!page.browseOpen) openBrowse(null); break;
      case 'reference': openDock(null); break;
      case 'step-next': moveStep(1); break;
      case 'step-prev': moveStep(-1); break;
      case 'tick': tickCurrent(); break;
      case 'sitting-next': goSitting('next'); break;
      case 'sitting-prev': goSitting('prev'); break;
    }
  });
}
