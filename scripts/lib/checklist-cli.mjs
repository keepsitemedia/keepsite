// The commands behind scripts/checklist.mjs, with Blobs, files and the
// console passed in, so the script itself stays a thin shell and every
// command runs under node --test against a memory store.
import { ID, validateContent } from '../../netlify/functions/lib/checklist/content.mjs';
import { storeName } from '../../netlify/functions/lib/checklist/store.mjs';
import { linkToken, pinFor } from '../../netlify/functions/lib/checklist/access.mjs';

export const SITE = 'https://www.keepsitemedia.com';

export const USAGE = `usage:
  KEEPSITE_TOKEN_SECRET=... node scripts/checklist.mjs link <slug> [--host <https://...>]
  node scripts/checklist.mjs push <file.json> [--slug <slug>] [--preview] [--check]
  node scripts/checklist.mjs pull <slug> [--preview]
  node scripts/checklist.mjs reset <slug> [--preview] [--yes]

push, pull and reset need NETLIFY_SITE_ID and NETLIFY_AUTH_TOKEN (push --check does not).
--preview targets the deploy-preview store. reset changes nothing without --yes.
--host prints the link on another host, such as a deploy preview.`;

const FLAGS = {
  link: ['--host'],
  push: ['--preview', '--check', '--slug'],
  pull: ['--preview'],
  reset: ['--preview', '--yes'],
};
const KNOWN = ['--preview', '--check', '--yes', '--slug', '--host'];
const VALUED = ['--slug', '--host'];

// Origin only: the path is always /checklist/<slug>/.
function checkHost(v) {
  let u;
  try { u = new URL(v); } catch { throw new Error(`bad host: ${v}`); }
  if (!v.startsWith('https://') || u.protocol !== 'https:') throw new Error(`--host must start with https://: ${v}`);
  if (u.pathname !== '/' || u.search || u.hash || u.username || u.password) throw new Error(`--host takes an origin only: ${v}`);
  return u.origin;
}

const checkSlug = (v) => {
  if (!ID.test(String(v))) throw new Error(`bad slug: ${v}`);
  return v;
};

export function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  if (!cmd) throw new Error('missing command');
  if (!Object.hasOwn(FLAGS, cmd)) throw new Error(`unknown command: ${cmd}`);

  const flags = new Set();
  const positional = [];
  let slugFlag = null;
  let host = null;
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (!a.startsWith('--')) { positional.push(a); continue; }
    if (!KNOWN.includes(a)) throw new Error(`unknown flag: ${a}`);
    if (!FLAGS[cmd].includes(a)) throw new Error(`${a} does not apply to ${cmd}`);
    if (VALUED.includes(a)) {
      const v = rest[++i];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value`);
      if (a === '--slug') slugFlag = checkSlug(v);
      else host = checkHost(v);
    } else flags.add(a);
  }

  const what = cmd === 'push' ? 'file' : 'slug';
  if (positional.length === 0) throw new Error(`missing ${what}`);
  if (positional.length > 1) throw new Error(`unexpected argument: ${positional[1]}`);
  const preview = flags.has('--preview');

  if (cmd === 'push') return { cmd, file: positional[0], preview, check: flags.has('--check'), slug: slugFlag };
  const slug = checkSlug(positional[0]);
  if (cmd === 'link') return { cmd, slug, host: host ?? SITE };
  return { cmd, slug, preview, yes: flags.has('--yes') };
}

const list = (v) => (Array.isArray(v) ? v : []);

export function contentCounts(doc) {
  const sittings = list(doc?.stages).flatMap((st) => list(st.sittings));
  return {
    slug: doc?.slug,
    stages: list(doc?.stages).length,
    sittings: sittings.length,
    steps: sittings.reduce((n, s) => n + list(s.steps).length, 0),
    minutes: sittings.reduce((n, s) => n + (Number(s.minutes) || 0), 0),
  };
}

export const progressSummary = (p) => ({
  ticked: Object.keys(p?.steps ?? {}).length,
  skipped: Object.keys(p?.skipped ?? {}).length,
  updatedAt: p?.updatedAt ?? null,
});

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
export const contextFor = (preview) => (preview ? 'deploy-preview' : 'production');

// io: { env, readFile(path), openStore(context) -> { name, store }, out(line), err(line) }.
// A failure throws; the script prints it and exits 1.
export async function run(args, io) {
  const { out, err } = io;
  if (args.cmd === 'link') {
    const secret = io.env.KEEPSITE_TOKEN_SECRET;
    if (!secret) throw new Error('set KEEPSITE_TOKEN_SECRET');
    out(`${args.host}/checklist/${args.slug}/?t=${linkToken(secret, args.slug)}`);
    out(`PIN ${pinFor(secret, args.slug)}`);
    out('Rotating KEEPSITE_TOKEN_SECRET changes both the link and the PIN.');
    return;
  }
  const context = contextFor(args.preview);
  if (args.cmd === 'push') {
    let doc;
    try { doc = JSON.parse(io.readFile(args.file)); } catch (e) { throw new Error(`${args.file}: ${e.message}`); }
    const errors = validateContent(doc);
    if (args.slug && doc?.slug !== args.slug) errors.push(`slug: file says ${JSON.stringify(doc?.slug)}, --slug says ${args.slug}`);
    if (errors.length) {
      for (const e of errors) err(e);
      throw new Error(`${plural(errors.length, 'error')}, nothing uploaded`);
    }
    const c = contentCounts(doc);
    const counts = `${c.stages} stages, ${c.sittings} sittings, ${c.steps} steps, ${c.minutes} minutes`;
    if (args.check) {
      out(`valid ${c.slug} -> ${storeName(context)}: ${counts}`);
      return;
    }
    const { name, store } = io.openStore(context);
    out(`Uploading ${c.slug} to ${name}...`);
    await store.putContent(doc.slug, doc);
    out(`pushed ${c.slug} -> ${name}: ${counts}`);
    return;
  }
  const { name, store } = io.openStore(context);
  if (args.cmd === 'pull') {
    const p = await store.getProgress(args.slug);
    out(JSON.stringify(p, null, 2));
    const s = progressSummary(p);
    err(`${s.ticked} steps ticked, ${s.skipped} sittings skipped, updated ${s.updatedAt ?? 'never'}`);
    return;
  }
  // reset
  const s = progressSummary(await store.getProgress(args.slug));
  const what = `progress and the PIN lock for ${args.slug} in ${name}: ${s.ticked} steps ticked, ${s.skipped} sittings skipped.`;
  if (!args.yes) {
    out(`Would clear ${what}`);
    out('Nothing changed. Pass --yes to clear.');
    return;
  }
  out(`Clearing ${what}`);
  await store.resetProgress(args.slug);
  await store.clearLocks(args.slug);
  out('Cleared.');
}
