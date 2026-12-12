import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { facts } = JSON.parse(await readFile(new URL('../data/facts.json', import.meta.url)));

test('у каждого факта на главной есть источник, https-ссылка, дата и оба языка', () => {
  assert.ok(facts.length > 0);
  for (const f of facts) {
    assert.ok(f.num, f.id);
    assert.ok(f.text.ru && f.text.kk, `${f.id}: текст ru/kk`);
    assert.ok(f.source.ru && f.source.kk, `${f.id}: источник ru/kk`);
    assert.match(f.url, /^https:\/\//, `${f.id}: ссылка`);
    assert.match(f.date, /^\d{4}-\d{2}-\d{2}$/, `${f.id}: дата`);
  }
});
