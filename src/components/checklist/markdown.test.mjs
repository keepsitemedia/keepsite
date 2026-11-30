import { test } from 'node:test';
import assert from 'node:assert/strict';
import { block, inline, plain } from './markdown.mjs';

test('raw HTML renders as text', () => {
  assert.equal(inline('a <b>bold</b> < c'), 'a &lt;b&gt;bold&lt;/b&gt; &lt; c');
  assert.ok(!block('<script>alert(1)</script>').includes('<script'));
});

test('https links open in a new tab', () => {
  assert.equal(
    inline('[site](https://example.com/a_b)'),
    '<a href="https://example.com/a_b" target="_blank" rel="noopener noreferrer">site</a>',
  );
});

test('mailto links stay in the tab', () => {
  assert.equal(inline('[mail](mailto:a@example.com)'), '<a href="mailto:a@example.com">mail</a>');
});

test('other schemes render as text', () => {
  assert.equal(inline('[x](javascript:alert(1))'), 'x');
  assert.equal(inline('[x](http://example.com)'), 'x');
  assert.equal(inline('[x](/local)'), 'x');
});

test('images render as their alt text', () => {
  assert.equal(inline('![a cat](https://example.com/c.png)'), 'a cat');
});

test('block markdown renders paragraphs and emphasis', () => {
  assert.equal(block('**Sitting**: one block.'), '<p><strong>Sitting</strong>: one block.</p>\n');
});

test('plain drops markup and decodes entities once', () => {
  assert.equal(plain('Add **bold** & [link](https://example.com) <x>'), 'Add bold & link <x>');
});
