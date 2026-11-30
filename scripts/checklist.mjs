// Operator tool for client checklists: print a client's link and PIN, upload
// their content file, read their progress, reset it.
//
//   KEEPSITE_TOKEN_SECRET=... node scripts/checklist.mjs link sample-bakery
//   NETLIFY_SITE_ID=... NETLIFY_AUTH_TOKEN=... node scripts/checklist.mjs push sample-bakery.json [--preview]
//   NETLIFY_SITE_ID=... NETLIFY_AUTH_TOKEN=... node scripts/checklist.mjs pull sample-bakery [--preview]
//   NETLIFY_SITE_ID=... NETLIFY_AUTH_TOKEN=... node scripts/checklist.mjs reset sample-bakery [--preview] --yes
//
// `push --check <file>` validates without uploading and needs no credentials.
import fs from 'node:fs';
import { getStore } from '@netlify/blobs';
import { blobsBackend } from '../netlify/functions/lib/office/backends.mjs';
import { checklistStore, storeName } from '../netlify/functions/lib/checklist/store.mjs';
import { linkToken, pinFor } from '../netlify/functions/lib/checklist/access.mjs';
import { validateContent } from '../netlify/functions/lib/checklist/content.mjs';
import { parseArgs, contentCounts, progressSummary, USAGE } from './lib/checklist-cli.mjs';

const SITE = 'https://www.keepsitemedia.com';
const fail = (msg, usage = false) => {
  console.error(msg);
  if (usage) console.error(USAGE);
  process.exit(1);
};

let args;
try { args = parseArgs(process.argv.slice(2)); } catch (err) { fail(`checklist: ${err.message}`, true); }

// Outside Netlify the SDK has no ambient site, so the loader hands it the
// site id and a personal access token, as pull-intake does.
function openStore(preview) {
  const siteID = process.env.NETLIFY_SITE_ID;
  const token = process.env.NETLIFY_AUTH_TOKEN;
  if (!siteID || !token) fail('checklist: set NETLIFY_SITE_ID and NETLIFY_AUTH_TOKEN', true);
  const name = storeName(preview ? 'deploy-preview' : 'production');
  const load = async () => ({ getStore: ({ name: n, consistency }) => getStore({ name: n, consistency, siteID, token }) });
  return { name, store: checklistStore(blobsBackend(name, load)) };
}

try {
  if (args.cmd === 'link') {
    const secret = process.env.KEEPSITE_TOKEN_SECRET;
    if (!secret) fail('checklist: set KEEPSITE_TOKEN_SECRET', true);
    console.log(`${SITE}/checklist/${args.slug}/?t=${linkToken(secret, args.slug)}`);
    console.log(`PIN ${pinFor(secret, args.slug)}`);
    console.log('Rotating KEEPSITE_TOKEN_SECRET changes both the link and the PIN.');
  } else if (args.cmd === 'push') {
    let doc;
    try { doc = JSON.parse(fs.readFileSync(args.file, 'utf8')); } catch (err) { fail(`checklist: ${args.file}: ${err.message}`); }
    const errors = validateContent(doc);
    if (args.slug && doc?.slug !== args.slug) errors.push(`slug: file says ${JSON.stringify(doc?.slug)}, --slug says ${args.slug}`);
    if (errors.length) {
      for (const e of errors) console.error(e);
      fail(`checklist: ${errors.length} error${errors.length === 1 ? '' : 's'}, nothing uploaded`);
    }
    const c = contentCounts(doc);
    const target = storeName(args.preview ? 'deploy-preview' : 'production');
    const report = (verb) => console.log(`${verb} ${c.slug} -> ${target}: ${c.stages} stages, ${c.sittings} sittings, ${c.steps} steps, ${c.minutes} minutes`);
    if (args.check) report('valid');
    else {
      await openStore(args.preview).store.putContent(doc.slug, doc);
      report('pushed');
    }
  } else if (args.cmd === 'pull') {
    const { store } = openStore(args.preview);
    const p = await store.getProgress(args.slug);
    console.log(JSON.stringify(p, null, 2));
    const s = progressSummary(p);
    console.error(`${s.ticked} steps ticked, ${s.skipped} sittings skipped, updated ${s.updatedAt ?? 'never'}`);
  } else if (args.cmd === 'reset') {
    const { name, store } = openStore(args.preview);
    const s = progressSummary(await store.getProgress(args.slug));
    console.log(`Would clear progress and the PIN lock for ${args.slug} in ${name}: ${s.ticked} steps ticked, ${s.skipped} sittings skipped.`);
    if (!args.yes) {
      console.log('Nothing changed. Pass --yes to clear.');
    } else {
      await store.resetProgress(args.slug);
      await store.clearLocks(args.slug);
      console.log('Cleared.');
    }
  }
} catch (err) {
  fail(`checklist: ${err.message}`);
}
