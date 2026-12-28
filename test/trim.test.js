import {LineWrap} from '../lib/index.js';
import assert from 'node:assert/strict';
import {test} from 'node:test';

test('untrimmed wrapping preserves spaces and their width', () => {
  const lw = new LineWrap({width: 4, trim: false});
  assert.equal(lw.wrap('ab  cd '), 'ab  \ncd ');
  assert.deepEqual([...lw.parts('ab  cd ')], [
    {str: 'ab  ', length: 4, last: false},
    {str: 'cd ', length: 3, last: true},
  ]);
  assert.equal(lw.wrap('  '), '  ');
  assert.equal(lw.wrap(' a  '), ' a  ');
  assert.equal(lw.wrap('a\u00a0b c'), 'a\u00a0b \nc');
});

test('untrimmed wrapping uses stock Unicode soft break opportunities', () => {
  const lw = new LineWrap({width: 4, trim: false});
  assert.equal(lw.wrap('a  、b'), 'a  、\nb');
  assert.equal(lw.wrap('https://a.co b'), 'https://\na.co \nb');
  assert.equal(lw.wrap('one\nsix'), 'one \nsix');
  assert.equal(new LineWrap({
    width: 4,
    trim: false,
    newlineReplacement: '',
  }).wrap('ab\ncd'), 'abcd');
});

test('untrimmed exact-width fragments do not overflow', () => {
  for (const overflow of [LineWrap.OVERFLOW_CLIP, LineWrap.OVERFLOW_ANYWHERE]) {
    const lw = new LineWrap({width: 4, trim: false, overflow});
    assert.equal(lw.wrap('ab  '), 'ab  ');
    assert.equal(lw.wrap('abcd'), 'abcd');
  }
});

test('untrimmed wrapping measures and preserves emoji clusters', () => {
  const narrow = new LineWrap({width: 1, trim: false});
  assert.deepEqual([...narrow.parts('👩‍🚀 x')], [
    {str: '👩‍🚀 ', length: 3, last: false},
    {str: 'x', length: 1, last: true},
  ]);
  const wide = new LineWrap({width: 4, trim: false});
  assert.deepEqual([...wide.parts('👩‍🚀 x')], [
    {str: '👩‍🚀 x', length: 4, last: true},
  ]);
});

test('untrimmed preserved mandatory breaks split logical lines', () => {
  const lw = new LineWrap({width: 4, trim: false, isNewline: null});
  assert.equal(lw.wrap('abcd\nxy'), 'abcd\nxy');
  assert.equal(lw.wrap('abcde\nxy'), 'abcde\nxy');
  assert.deepEqual([...lw.parts('a \nb ')], [
    {str: 'a ', length: 2, last: false},
    {str: 'b ', length: 2, last: true},
  ]);
  const wide = new LineWrap({trim: false, isNewline: null, newline: '|'});
  assert.deepEqual([...wide.lines('a  \r\n\r\nb \n')], ['a  ', '', 'b ', '']);
  assert.equal(wide.wrap('a  \r\n\r\nb \n'), 'a  ||b |');
  for (const sep of ['\r', '\n', '\v', '\f', '\x85', '\u2028', '\u2029']) {
    assert.equal(wide.wrap(`a${sep}b`), 'a|b');
  }
});

test('default and explicit trim=true retain the existing behavior', () => {
  for (const opts of [{}, {trim: true}]) {
    const lw = new LineWrap({width: 4, ...opts});
    assert.equal(lw.wrap('ab  cd '), 'ab\ncd');
    assert.equal(lw.wrap('https://example.com'), 'https://example.com');
    assert.equal(new LineWrap({
      width: 4,
      overflow: LineWrap.OVERFLOW_CLIP,
      ...opts,
    }).wrap('abcd'), 'abc…');
  }
});
