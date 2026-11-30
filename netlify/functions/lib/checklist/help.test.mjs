import { test } from 'node:test';
import assert from 'node:assert/strict';
import { helpSubject, SUBJECT_MAX } from './help.mjs';

const len = (s) => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].length;

test('a chosen step gives the title and the step\'s first line', () => {
  assert.equal(helpSubject('Footer and menu', 'Reorder the menu.\nThen check it on a phone.'), 'Footer and menu: Reorder the menu.');
});

test('no step gives the title alone, the same format', () => {
  assert.equal(helpSubject('Footer and menu'), 'Footer and menu');
  assert.equal(helpSubject('Footer and menu', ''), 'Footer and menu');
  assert.equal(helpSubject('', null), 'Checklist');
});

test('blank lines and runs of space are read as a sentence', () => {
  assert.equal(helpSubject('  A  title ', '\n\n  Do   this.  \nNot this.'), 'A title: Do this.');
});

test('the whole subject is cut to the limit, title included', () => {
  const s = helpSubject('T'.repeat(50), 'w '.repeat(200));
  assert.ok(len(s) <= SUBJECT_MAX, `length ${len(s)}`);
  assert.ok(s.endsWith('…'));
  assert.ok(s.startsWith('T'.repeat(50) + ': '));
  const long = helpSubject('x'.repeat(300));
  assert.equal(len(long), SUBJECT_MAX);
});

test('a cut never splits a character, so the mail link can always be made', () => {
  for (let pad = 100; pad < 125; pad++) {
    const s = helpSubject('Photos', `${'a'.repeat(pad)}😀👩‍👩‍👧é😀😀`);
    assert.doesNotThrow(() => encodeURIComponent(s), `pad ${pad}`);
    assert.ok(len(s) <= SUBJECT_MAX);
    assert.ok(!/\p{Cs}/u.test(s.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')), 'no lone surrogate');
  }
});
