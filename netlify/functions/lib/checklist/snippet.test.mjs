import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plainText, snippet } from './snippet.mjs';

const marked = (r) => r.marks.map(([a, b]) => r.text.slice(a, b));

test('plain text drops markdown syntax and keeps the words', () => {
  assert.equal(plainText('**Bold** and _soft_ and `code`'), 'Bold and soft and code');
  assert.equal(plainText('Go to [the help page](https://example.com/help) now'), 'Go to the help page now');
  assert.equal(plainText('Check the hours.\n\nThen fix:\n\n- weekday\n- weekend'), 'Check the hours. Then fix: weekday weekend');
  assert.equal(plainText('# Heading\n> quoted'), 'Heading quoted');
  assert.equal(plainText('| Page | Title |\n|---|---|\n| Home | Welcome |'), 'Page Title Home Welcome');
  assert.equal(plainText('1. first\n2. second'), 'first second');
  assert.equal(plainText('snake_case_name stays'), 'snake_case_name stays');
  assert.equal(plainText(null), '');
});

test('the snippet is the first step holding a query word, with every query word marked', () => {
  const r = snippet(['Reorder the menu.', 'Add the **TikTok** link to the footer.'], 'tiktok footer');
  assert.equal(r.text, 'Add the TikTok link to the footer.');
  assert.deepEqual(marked(r), ['TikTok', 'footer']);
  assert.equal(r.step, 1);
});

test('marks are case-insensitive and cover each occurrence', () => {
  const r = snippet(['Menu, menu and MENU.'], 'menu');
  assert.deepEqual(marked(r), ['Menu', 'menu', 'MENU']);
});

test('a long step is cut to a window around the first match, with ellipses', () => {
  const long = `${'word '.repeat(40)}the Pinterest board ${'more '.repeat(40)}`;
  const r = snippet([long], 'pinterest', { width: 60 });
  assert.ok(r.text.length <= 62, `length ${r.text.length}`);
  assert.ok(r.text.startsWith('…'));
  assert.ok(r.text.endsWith('…'));
  assert.deepEqual(marked(r), ['Pinterest']);
});

test('a match near the start does not get a leading ellipsis', () => {
  const r = snippet([`Pinterest ${'x '.repeat(80)}`], 'pinterest', { width: 40 });
  assert.ok(!r.text.startsWith('…'));
  assert.equal(r.marks[0][0], 0);
});

test('words that only the title holds give no snippet', () => {
  assert.equal(snippet(['Reorder the menu.'], 'footer'), null);
  assert.equal(snippet(['Reorder the menu.'], '   '), null);
  assert.equal(snippet([], 'menu'), null);
});

test('only the words the head lacks pick the step', () => {
  const r = snippet(['Footer first.', 'Then the TikTok link.'], 'footer tiktok', { skip: ['footer'] });
  assert.equal(r.step, 1);
  assert.deepEqual(marked(r), ['TikTok']);
});

test('marks never overlap when one query word holds another', () => {
  const r = snippet(['The photographer photographs.'], 'photo photograph');
  assert.deepEqual(marked(r), ['photograph', 'photograph']);
});

test('a markdown link in the step is searched by its words, not its address', () => {
  assert.equal(snippet(['See [the page](https://example.com/zebra).'], 'zebra'), null);
});

test('a word matches at the start of a word, never inside one', () => {
  const r = snippet(['Salted Rim and other drinks.', 'Write the alt text for each photo.'], 'alt');
  assert.equal(r.step, 1);
  assert.deepEqual(marked(r), ['alt']);
  assert.equal(snippet(['Salted Rim.'], 'alt'), null, 'inside a word is no match');
});

test('the start of a word is the start of a longer word too, and is marked as typed', () => {
  const r = snippet(['Photograph the Alt-tags and the menu.'], 'alt photo');
  assert.deepEqual(marked(r), ['Photo', 'Alt']);
});

test('the step with the most query words is quoted', () => {
  const r = snippet(['Footer only.', 'Footer and the TikTok link.'], 'footer tiktok');
  assert.equal(r.step, 1);
});
