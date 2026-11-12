const { test } = require('node:test');
const assert = require('node:assert/strict');
const { baselineWindow, normalizeText, keywordInput, countMentions, searchExcerpt, matchesKeywords } = require('../lib/shorthand-core.js');

test('baseline: exactly 30 ascending calendar days across months, years and leap years', () => {
  for (const [now, from, to] of [
    ['2024-03-01T12:00:00Z', '2024-01-31', '2024-02-29'],
    ['2023-03-01T12:00:00Z', '2023-01-30', '2023-02-28'],
    ['2025-01-01T12:00:00Z', '2024-12-02', '2024-12-31'],
    ['2024-05-01T12:00:00Z', '2024-04-01', '2024-04-30'],
  ]) {
    const date = new Date(now);
    const result = baselineWindow(date);
    assert.equal(result.from, from);
    assert.equal(result.to, to);
    assert.equal(result.days.length, 30);
    assert.equal(new Set(result.days).size, 30);
    assert.deepEqual(result.days, [...result.days].sort());
    for (let i = 1; i < 30; i++) assert.equal(Date.parse(result.days[i]) - Date.parse(result.days[i - 1]), 86400000);
    assert.equal(date.toISOString(), now.replace('Z', '.000Z'));
  }
});

test('baseline uses Sao Paulo midnight and historical daylight saving, not host timezone', () => {
  assert.equal(baselineWindow(new Date('2024-03-01T02:59:59Z')).to, '2024-02-28');
  assert.equal(baselineWindow(new Date('2024-03-01T03:00:00Z')).to, '2024-02-29');
  assert.equal(baselineWindow(new Date('2018-12-01T01:59:59Z')).to, '2018-11-29');
  assert.equal(baselineWindow(new Date('2018-12-01T02:00:00Z')).to, '2018-11-30');
  assert.equal(baselineWindow().days.length, 30);
  assert.throws(() => baselineWindow(new Date(NaN)), /Data inválida/);
});

test('normalization handles composed/decomposed and extended combining marks without altering whitespace', () => {
  assert.equal(normalizeText('AÇÃO JoA\u0303O Ç É\u1ab0\t中文'), 'acao joao c e\t中文');
});

test('keyword validation: string, trimmed 2..150 characters and at most 10 whitespace tokens', () => {
  for (const value of [null, undefined, 12, {}, [], true]) assert.throws(() => keywordInput(value), /devem ser uma string/);
  for (const value of ['', '  ', 'a', ' a ', 'x'.repeat(151)]) assert.throws(() => keywordInput(value), /2 a 150/);
  assert.deepEqual(keywordInput('  SAÚDE\tEducação\nAÇÃO  '), ['saude', 'educacao', 'acao']);
  assert.deepEqual(keywordInput('ab'), ['ab']);
  assert.equal(keywordInput('x'.repeat(150))[0].length, 150);
  assert.equal(keywordInput(Array(10).fill('ab').join(' ')).length, 10);
  assert.throws(() => keywordInput(Array(11).fill('ab').join(' ')), /máximo 10/);
  assert.throws(() => keywordInput('\u0301\u0302'), /válidas/);
});

test('mentions count whole normalized names with repeated whitespace and accents', () => {
  const text = 'João Silva; JOAO\t \nSILVA! Joa\u0303o Silva. João Silveira, João Silvares, SuperJoão Silva.';
  assert.equal(countMentions(text, '  joão   silva ').count, 3);
  assert.equal(countMentions(text, 'Silva').count, 4);
  assert.equal(countMentions('Ana Ana Ana', 'Ana Ana').count, 1);
  assert.deepEqual(countMentions('ninguém', 'João Silva'), { count: 0, excerpt: '' });
});

test('Unicode letters/numbers are boundaries, including astral characters', () => {
  assert.equal(countMentions('éAna Anaé 中Ana Ana中 1Ana Ana2 𝒜Ana Ana𝟙 (Ana) _Ana_', 'Ana').count, 2);
  assert.equal(countMentions('李明 李明天 前李明', '李明').count, 1);
});

test('literal special characters cannot inject regex and blank/short names never match', () => {
  for (const name of ['A+B', 'A.B', '[Ana]', '(Ana)', 'A*B', 'A\\B', '^Ana$', 'A|B', 'A?B']) {
    assert.equal(countMentions(`${name}; ${name}`, name).count, 2, name);
  }
  for (const name of ['', ' \t\n', 'a', 'á', '\u0301\u0302']) {
    assert.deepEqual(countMentions('a á João', name), { count: 0, excerpt: '' });
  }
});

test('excerpts preserve original offsets after decomposed accents, whitespace and surrogate pairs', () => {
  const prefix = 'a\u0301😀 '.repeat(250);
  const target = 'JOA\u0303O\t\nSILVA';
  const text = prefix + target + ' fim '.repeat(250);
  const result = countMentions(text, 'joao silva');
  assert.equal(result.count, 1);
  assert.ok(result.excerpt.includes(target));
  assert.ok(result.excerpt.length <= 500);
  assert.ok(text.includes(result.excerpt));
  assert.doesNotMatch(result.excerpt, /^\p{M}|^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/u);
  assert.equal(countMentions('Joa\u0303o', 'João').excerpt, 'Joa\u0303o');
});

test('search excerpt chooses earliest textual term regardless of list order; fallback is beginning', () => {
  const text = 'início '.repeat(150) + 'SAU\u0301DE' + ' meio '.repeat(150) + 'Educação';
  const excerpt = searchExcerpt(text, ['educacao', 'saúde']);
  assert.ok(excerpt.includes('SAU\u0301DE'));
  assert.ok(excerpt.length <= 500);
  assert.equal(searchExcerpt('abc', []), 'abc');
  assert.equal(searchExcerpt('abc', ['', '  ', 'ausente']), 'abc');
  assert.equal(searchExcerpt('x'.repeat(700), ['ausente']), 'x'.repeat(500));
  assert.equal(searchExcerpt('', ['saude']), '');
});

test('part context counts crossing mentions once, never mentions owned by previous part', () => {
  const prefix = 'João Silva falou. Em seguida João ';
  const result = countMentions(prefix + 'Silva respondeu. João Silva concluiu.', 'João Silva', prefix.length);
  assert.equal(result.count, 2);
  assert.ok(result.excerpt.includes('João Silva falou.'));
  assert.equal(countMentions('João Silva. Nenhuma menção nova.', 'João Silva', 12).count, 0);
  assert.equal(countMentions('João Silvares. João Silva.', 'João Silva', 4).count, 1);
});

test('keyword matching requires all normalized substrings, not whole words', () => {
  assert.equal(matchesKeywords('EDUCAÇÃO e sau\u0301de pública', ['educa', 'SAÚDE']), true);
  assert.equal(matchesKeywords('Educação', ['educa', 'saude']), false);
  assert.equal(matchesKeywords('', []), true);
});
