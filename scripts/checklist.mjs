// Operator tool for client checklists: print a client's link and PIN, upload
// their content file, read their progress, reset it.
//
//   KEEPSITE_TOKEN_SECRET=... node scripts/checklist.mjs link sample-bakery [--host https://...]
//   NETLIFY_SITE_ID=... NETLIFY_AUTH_TOKEN=... node scripts/checklist.mjs push sample-bakery.json [--preview]
//   NETLIFY_SITE_ID=... NETLIFY_AUTH_TOKEN=... node scripts/checklist.mjs pull sample-bakery [--preview]
//   NETLIFY_SITE_ID=... NETLIFY_AUTH_TOKEN=... node scripts/checklist.mjs reset sample-bakery [--preview] --yes
//
// `push --check <file>` validates without uploading and needs no credentials.
import fs from 'node:fs';
import { getStore } from '@netlify/blobs';
import { blobsBackend } from '../netlify/functions/lib/office/backends.mjs';
import { checklistStore, storeName } from '../netlify/functions/lib/checklist/store.mjs';
import { parseArgs, run, USAGE } from './lib/checklist-cli.mjs';

const fail = (msg, usage = false) => {
  console.error(`checklist: ${msg}`);
  if (usage) console.error(USAGE);
  process.exit(1);
};

let args;
try { args = parseArgs(process.argv.slice(2)); } catch (err) { fail(err.message, true); }

// Outside Netlify the SDK has no ambient site, so the loader hands it the
// site id and a personal access token, as pull-intake does. The context is
// always named here, never read from the environment.
function openStore(context) {
  const siteID = process.env.NETLIFY_SITE_ID;
  const token = process.env.NETLIFY_AUTH_TOKEN;
  if (!siteID || !token) fail('set NETLIFY_SITE_ID and NETLIFY_AUTH_TOKEN', true);
  const name = storeName(context);
  const load = async () => ({ getStore: ({ name: n, consistency }) => getStore({ name: n, consistency, siteID, token }) });
  return { name, store: checklistStore(blobsBackend(name, load)) };
}

try {
  await run(args, {
    env: process.env,
    readFile: (f) => fs.readFileSync(f, 'utf8'),
    openStore,
    out: (line) => console.log(line),
    err: (line) => console.error(line),
  });
} catch (err) {
  fail(err.message);
}
