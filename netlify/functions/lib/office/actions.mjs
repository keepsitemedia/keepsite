// The endpoint at src/pages/office/api/[action].ts dispatches on this map.
// Every entry except login runs behind the middleware guard.
import { login } from './actions/login.mjs';
import { logout } from './actions/logout.mjs';
import { client } from './actions/client.mjs';
import { contact } from './actions/contact.mjs';
import { stage } from './actions/stage.mjs';
import { task } from './actions/task.mjs';
import { settings } from './actions/settings.mjs';
import { exportData } from './actions/export.mjs';
import { send } from './actions/send.mjs';
import { meeting } from './actions/meeting.mjs';
import { payment } from './actions/payment.mjs';
import { agreement } from './actions/agreement.mjs';
import { document } from './actions/document.mjs';
import { feed } from './actions/feed.mjs';
import { research } from './actions/research.mjs';
import { checklist } from './actions/checklist.mjs';

export const actions = { __proto__: null, login, logout, client, contact, stage, task, settings, export: exportData, send, meeting, payment, agreement, document, feed, research, checklist };
