import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseArgs, contentCounts, progressSummary, USAGE } from './checklist-cli.mjs';

const sample = JSON.parse(fs.readFileSync(new URL('../../netlify/functions/lib/checklist/fixtures/sample.json', import.meta.url), 'utf8'));

test('link takes a slug', () => {
  assert.deepEqual(parseArgs(['link', 'sample-bakery']), { cmd: 'link', slug: 'sample-bakery', preview: false, yes: false });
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
