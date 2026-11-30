import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseArgs, contentCounts, progressSummary, run, contextFor, SITE, USAGE } from './checklist-cli.mjs';
import { checklistStore, storeName } from '../../netlify/functions/lib/checklist/store.mjs';
import { linkToken, pinFor } from '../../netlify/functions/lib/checklist/access.mjs';
import { memoryBackend } from '../../netlify/functions/lib/office/backends.mjs';

const sample = JSON.parse(fs.readFileSync(new URL('../../netlify/functions/lib/checklist/fixtures/sample.json', import.meta.url), 'utf8'));

test('link takes a slug', () => {
  assert.deepEqual(parseArgs(['link', 'sample-bakery']), { cmd: 'link', slug: 'sample-bakery', host: SITE });
});

test('push takes a file, --preview and --check', () => {
  assert.deepEqual(parseArgs(['push', 'a.json']), { cmd: 'push', file: 'a.json', preview: false, check: false, slug: null });
  const p = parseArgs(['push', '--preview', 'a.json', '--check']);
  assert.equal(p.preview, true);
  assert.equal(p.check, true);
  assert.equal(p.file, 'a.json');
});

test('push accepts an explicit --slug', () => {
  assert.equal(parseArgs(['push', 'a.json', '--slug', 'sample-bakery']).slug, 'sample-bakery');
  assert.throws(() => parseArgs(['push', 'a.json', '--slug']), /--slug/);
  assert.throws(() => parseArgs(['push', 'a.json', '--slug', 'Bad Slug']), /bad slug/);
});

test('pull and reset take a slug and --preview; reset takes --yes', () => {
  assert.deepEqual(parseArgs(['pull', 'sample-bakery', '--preview']), { cmd: 'pull', slug: 'sample-bakery', preview: true, yes: false });
  const r = parseArgs(['reset', 'sample-bakery', '--yes']);
  assert.equal(r.yes, true);
  assert.equal(r.preview, false);
});

test('--yes is refused outside reset, --check outside push', () => {
  assert.throws(() => parseArgs(['pull', 'sample-bakery', '--yes']), /--yes/);
  assert.throws(() => parseArgs(['pull', 'sample-bakery', '--check']), /--check/);
});

test('errors: no command, unknown command, missing or extra argument, bad slug, unknown flag', () => {
  assert.throws(() => parseArgs([]), /missing command/);
  assert.throws(() => parseArgs(['frob']), /unknown command: frob/);
  assert.throws(() => parseArgs(['link']), /missing/);
  assert.throws(() => parseArgs(['push']), /missing/);
  assert.throws(() => parseArgs(['link', 'a', 'b']), /unexpected/);
  assert.throws(() => parseArgs(['link', 'Not_A_Slug']), /bad slug/);
  assert.throws(() => parseArgs(['pull', 'a', '--nope']), /unknown flag: --nope/);
});

test('usage names every command', () => {
  for (const c of ['link', 'push', 'pull', 'reset']) assert.match(USAGE, new RegExp(c));
});

test('counts for the fixture', () => {
  const c = contentCounts(sample);
  assert.equal(c.slug, 'sample-bakery');
  assert.equal(c.stages, sample.stages.length);
  assert.equal(c.sittings, sample.stages.flatMap((s) => s.sittings).length);
  assert.equal(c.steps, sample.stages.flatMap((s) => s.sittings).flatMap((s) => s.steps).length);
  assert.equal(c.minutes, sample.stages.flatMap((s) => s.sittings).reduce((n, s) => n + s.minutes, 0));
  assert.ok(c.stages >= 2 && c.sittings >= 4 && c.steps >= 6 && c.minutes > 0);
});

test('counts tolerate missing arrays', () => {
  assert.deepEqual(contentCounts({}), { slug: undefined, stages: 0, sittings: 0, steps: 0, minutes: 0 });
});

test('progress summary counts ticks and skips', () => {
  assert.deepEqual(progressSummary({ steps: { a: {}, b: {} }, skipped: { x: {} }, updatedAt: 'T' }), { ticked: 2, skipped: 1, updatedAt: 'T' });
  assert.deepEqual(progressSummary({ steps: {}, skipped: {}, updatedAt: null }), { ticked: 0, skipped: 0, updatedAt: null });
});

test('link --host takes an https origin', () => {
  const host = 'https://deploy-preview-12--example.netlify.app';
  assert.equal(parseArgs(['link', 'sample-bakery', '--host', host]).host, host);
  assert.equal(parseArgs(['link', '--host', `${host}/`, 'sample-bakery']).host, host);
  for (const bad of ['http://example.com', 'example.com', 'javascript:alert(1)', 'https://x.test/path', 'https://x.test/?q=1', 'https://u:p@x.test']) {
    assert.throws(() => parseArgs(['link', 'sample-bakery', '--host', bad]), /host/, bad);
  }
  assert.throws(() => parseArgs(['link', 'sample-bakery', '--host']), /--host needs a value/);
  assert.throws(() => parseArgs(['pull', 'sample-bakery', '--host', 'https://x.test']), /--host does not apply to pull/);
});

// A fake io: a memory store per context, and the lines each stream got.
function harness(files = {}) {
  const stores = new Map();
  const opened = [];
  const io = {
    env: { KEEPSITE_TOKEN_SECRET: 's' },
    readFile: (f) => {
      if (!Object.hasOwn(files, f)) throw new Error('ENOENT');
      return files[f];
    },
    openStore: (context) => {
      opened.push(context);
      const name = storeName(context);
      if (!stores.has(name)) stores.set(name, checklistStore(memoryBackend()));
      return { name, store: stores.get(name) };
    },
    out: (l) => io.lines.push(l),
    err: (l) => io.errs.push(l),
    lines: [],
    errs: [],
  };
  return { io, stores, opened };
}

test('link prints the link on the default host or on --host', async () => {
  const { io } = harness();
  await run(parseArgs(['link', 'sample-bakery']), io);
  assert.equal(io.lines[0], `${SITE}/checklist/sample-bakery/?t=${linkToken('s', 'sample-bakery')}`);
  assert.equal(io.lines[1], `PIN ${pinFor('s', 'sample-bakery')}`);
  const h = harness();
  await run(parseArgs(['link', 'sample-bakery', '--host', 'https://deploy-preview-3--x.netlify.app']), h.io);
  assert.match(h.io.lines[0], /^https:\/\/deploy-preview-3--x\.netlify\.app\/checklist\/sample-bakery\/\?t=/);
  const none = harness();
  none.io.env = {};
  await assert.rejects(run(parseArgs(['link', 'sample-bakery']), none.io), /KEEPSITE_TOKEN_SECRET/);
});

test('--preview selects the preview context; without it, production', async () => {
  assert.equal(contextFor(true), 'deploy-preview');
  assert.equal(contextFor(false), 'production');
  const { io, opened, stores } = harness({ 'a.json': JSON.stringify(sample) });
  await run(parseArgs(['push', 'a.json', '--preview']), io);
  await run(parseArgs(['pull', 'sample-bakery']), io);
  await run(parseArgs(['reset', 'sample-bakery', '--preview']), io);
  assert.deepEqual(opened, ['deploy-preview', 'production', 'deploy-preview']);
  assert.deepEqual(await stores.get('checklists-preview').getContent('sample-bakery'), sample);
  assert.equal(await stores.get('checklists').getContent('sample-bakery'), null);
});

test('push prints the target store before it uploads', async () => {
  const { io, stores } = harness({ 'a.json': JSON.stringify(sample) });
  let linesAtUpload = null;
  const real = io.openStore;
  io.openStore = (c) => {
    const o = real(c);
    const put = o.store.putContent;
    o.store.putContent = async (...a) => { linesAtUpload = [...io.lines]; return put(...a); };
    return o;
  };
  await run(parseArgs(['push', 'a.json']), io);
  assert.deepEqual(linesAtUpload, ['Uploading sample-bakery to checklists...']);
  assert.match(io.lines[1], /^pushed sample-bakery -> checklists: /);
  assert.deepEqual(await stores.get('checklists').getContent('sample-bakery'), sample);
});

test('push --check and a bad file upload nothing', async () => {
  const { io, opened } = harness({ 'a.json': JSON.stringify(sample), 'bad.json': '{}', 'junk.json': '{nope' });
  await run(parseArgs(['push', 'a.json', '--check']), io);
  assert.match(io.lines[0], /^valid sample-bakery -> checklists: /);
  await assert.rejects(run(parseArgs(['push', 'bad.json']), io), /nothing uploaded/);
  await assert.rejects(run(parseArgs(['push', 'junk.json']), io), /junk\.json/);
  await assert.rejects(run(parseArgs(['push', 'a.json', '--slug', 'other']), io), /nothing uploaded/);
  assert.deepEqual(opened, []);
});

test('reset changes nothing without --yes, and clears progress and every lock with it', async () => {
  const { io, stores } = harness();
  const { store } = io.openStore('production');
  await store.setStep('sample-bakery', 's-footer', true, 'T');
  for (let i = 0; i < 5; i++) await store.claimAttempt('sample-bakery', 0);
  await store.claimAttempt('sample-bakery', 15 * 60000);
  await run(parseArgs(['reset', 'sample-bakery']), io);
  assert.deepEqual(io.lines, [
    'Would clear progress and the PIN lock for sample-bakery in checklists: 1 steps ticked, 0 sittings skipped.',
    'Nothing changed. Pass --yes to clear.',
  ]);
  assert.deepEqual(Object.keys((await store.getProgress('sample-bakery')).steps), ['s-footer']);
  assert.equal((await store.lockState('sample-bakery', 0)).locked, true);

  io.lines.length = 0;
  await run(parseArgs(['reset', 'sample-bakery', '--yes']), io);
  assert.deepEqual(io.lines, [
    'Clearing progress and the PIN lock for sample-bakery in checklists: 1 steps ticked, 0 sittings skipped.',
    'Cleared.',
  ]);
  assert.deepEqual((await store.getProgress('sample-bakery')).steps, {});
  assert.equal((await store.lockState('sample-bakery', 0)).locked, false);
  assert.equal((await store.claimAttempt('sample-bakery', 15 * 60000)).left, 4);
  assert.equal(stores.size, 1);
});

test('pull prints progress on stdout and a summary on stderr', async () => {
  const { io } = harness();
  await io.openStore('deploy-preview').store.setStep('sample-bakery', 's-footer', true, 'T');
  await run(parseArgs(['pull', 'sample-bakery', '--preview']), io);
  assert.deepEqual(JSON.parse(io.lines[0]).steps, { 's-footer': { at: 'T' } });
  assert.deepEqual(io.errs, ['1 steps ticked, 0 sittings skipped, updated T']);
});
