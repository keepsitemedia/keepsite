import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyAction, KEYS } from './keys.mjs';

const ev = (key, mods = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, isComposing: false, ...mods });
const ctx = (over = {}) => ({ focus: 'none', sheet: false, help: false, browse: false, dock: false, sitting: true, ...over });
const act = (key, over, mods) => keyAction(ev(key, mods), ctx(over));

test('each shortcut maps to its action on a quiet page', () => {
  assert.equal(act('j'), 'step-next');
  assert.equal(act('ArrowDown'), 'step-next');
  assert.equal(act('k'), 'step-prev');
  assert.equal(act('ArrowUp'), 'step-prev');
  assert.equal(act('x'), 'tick');
  assert.equal(act(' '), 'tick');
  assert.equal(act('n'), 'sitting-next');
  assert.equal(act('p'), 'sitting-prev');
  assert.equal(act('/'), 'search');
  assert.equal(act('b'), 'browse');
  assert.equal(act('r'), 'reference');
  assert.equal(act('?', {}, { shiftKey: true }), 'sheet');
});

test('caps lock does not stop a letter, but shift does', () => {
  assert.equal(act('J'), 'step-next');
  assert.equal(act('J', {}, { shiftKey: true }), null);
  assert.equal(act('N', {}, { shiftKey: true }), null);
});

test('nothing fires with a modifier held', () => {
  for (const mod of ['ctrlKey', 'metaKey', 'altKey']) {
    for (const key of ['j', 'x', 'n', '/', 'b', 'r', '?', 'Escape', ' ']) {
      assert.equal(act(key, {}, { [mod]: true }), null, `${mod}+${key}`);
    }
  }
});

test('nothing fires during IME composition', () => {
  for (const key of ['j', 'x', 'Escape', 'Process']) assert.equal(act(key, {}, { isComposing: true }), null, key);
  assert.equal(act('Process'), null);
});

test('nothing but Escape fires while she is typing in a field', () => {
  for (const key of ['j', 'k', 'x', ' ', 'n', 'p', '/', 'b', 'r', '?', 'ArrowDown']) {
    assert.equal(act(key, { focus: 'typing' }), null, key);
  }
  assert.equal(act('Escape', { focus: 'typing', browse: true }), 'close-browse');
  assert.equal(act('Escape', { focus: 'typing' }), null);
});

test('Escape closes the innermost open thing, one at a time', () => {
  assert.equal(act('Escape', { sheet: true, help: true, browse: true, dock: true }), 'close-sheet');
  assert.equal(act('Escape', { help: true, browse: true, dock: true }), 'close-help');
  assert.equal(act('Escape', { browse: true, dock: true }), 'close-browse');
  assert.equal(act('Escape', { dock: true }), 'close-dock');
  assert.equal(act('Escape'), null);
});

test('the open sheet takes every key but Escape', () => {
  for (const key of ['j', 'x', '/', 'b', '?']) assert.equal(act(key, { sheet: true }), null, key);
});

test('Space and the arrows keep their own meaning on a control', () => {
  assert.equal(act(' ', { focus: 'step' }), null, 'the box toggles itself');
  assert.equal(act(' ', { focus: 'control' }), null);
  assert.equal(act('ArrowDown', { focus: 'control' }), null);
  assert.equal(act('ArrowDown', { focus: 'scroller' }), null);
  assert.equal(act('ArrowDown', { focus: 'step' }), 'step-next');
  assert.equal(act('j', { focus: 'control' }), 'step-next', 'letters still work from a button');
  assert.equal(act('x', { focus: 'step' }), 'tick');
});

test('sitting keys rest while browse is open or nothing is open', () => {
  for (const key of ['j', 'k', 'x', ' ', 'n', 'p', 'ArrowDown']) {
    assert.equal(act(key, { browse: true }), null, `browse ${key}`);
    assert.equal(act(key, { sitting: false }), null, `none ${key}`);
  }
  assert.equal(act('/', { browse: true }), 'search');
  assert.equal(act('r', { sitting: false }), 'reference');
});

test('unbound keys do nothing', () => {
  for (const key of ['a', 'Enter', 'Tab', 'ArrowLeft', 'F5', '1']) assert.equal(act(key), null, key);
});

test('the sheet lists every action a key can start', () => {
  const listed = new Set(KEYS.map((k) => k.action));
  for (const a of ['step-next', 'step-prev', 'tick', 'sitting-next', 'sitting-prev', 'search', 'browse', 'reference', 'sheet']) {
    assert.ok(listed.has(a), a);
  }
  for (const k of KEYS) assert.ok(k.keys.length > 0 && k.label.length > 0);
});
