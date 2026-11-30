// Argument parsing and count logic for scripts/checklist.mjs, kept pure so
// the script itself stays a thin shell around Blobs and the console.
import { ID } from '../../netlify/functions/lib/checklist/content.mjs';

export const USAGE = `usage:
  KEEPSITE_TOKEN_SECRET=... node scripts/checklist.mjs link <slug>
  node scripts/checklist.mjs push <file.json> [--slug <slug>] [--preview] [--check]
  node scripts/checklist.mjs pull <slug> [--preview]
  node scripts/checklist.mjs reset <slug> [--preview] [--yes]

push, pull and reset need NETLIFY_SITE_ID and NETLIFY_AUTH_TOKEN (push --check does not).
--preview targets the deploy-preview store. reset changes nothing without --yes.`;

const FLAGS = {
  link: [],
  push: ['--preview', '--check', '--slug'],
  pull: ['--preview'],
  reset: ['--preview', '--yes'],
};
const KNOWN = ['--preview', '--check', '--yes', '--slug'];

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
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (!a.startsWith('--')) { positional.push(a); continue; }
    if (!KNOWN.includes(a)) throw new Error(`unknown flag: ${a}`);
    if (!FLAGS[cmd].includes(a)) throw new Error(`${a} does not apply to ${cmd}`);
    if (a === '--slug') {
      const v = rest[++i];
      if (v === undefined || v.startsWith('--')) throw new Error('--slug needs a value');
      slugFlag = checkSlug(v);
    } else flags.add(a);
  }

  const what = cmd === 'push' ? 'file' : 'slug';
  if (positional.length === 0) throw new Error(`missing ${what}`);
  if (positional.length > 1) throw new Error(`unexpected argument: ${positional[1]}`);
  const preview = flags.has('--preview');

  if (cmd === 'push') return { cmd, file: positional[0], preview, check: flags.has('--check'), slug: slugFlag };
  const slug = checkSlug(positional[0]);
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
