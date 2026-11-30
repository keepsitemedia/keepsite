// The checklist dashboard's entry. The PIN screen has no data block, so
// nothing here runs there.
import { start } from './checklist/boot';
import type { Boot } from './checklist/state';

const dataEl = document.getElementById('checklist-data');
if (dataEl) start(JSON.parse(dataEl.textContent || '{}') as Boot, dataEl);
