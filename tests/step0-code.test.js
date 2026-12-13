import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ageFromGrade, pickStepZero } from '../logic/step0.js';
import { generateCode, normalizeCode, isValidCode, findAnswer } from '../logic/code.js';

const { opportunities } = JSON.parse(await readFile(new URL('../data/step0.json', import.meta.url)));

test('возраст по классу', () => {
  assert.equal(ageFromGrade(8), 14);
});

test('7-класснику (13 лет) не предлагаем работу с 14 лет', () => {
  const picked = pickStepZero(opportunities, { grade: 7, tags: ['tech'] }, 10);
  assert.ok(picked.every((o) => o.minAge <= 13));
  assert.ok(!picked.some((o) => o.id === 'enbek-summer'));
});

test('своя сфера выше, чем «подходит всем»', () => {
  const [first] = pickStepZero(opportunities, { grade: 9, tags: ['it'] });
  assert.ok(first.tags.includes('it'));
});

test('не больше 3 возможностей', () => {
  assert.ok(pickStepZero(opportunities, { grade: 10, tags: ['tech', 'it'] }).length <= 3);
});

test('код формата ST-XXXXXX без похожих символов, старые 4-символьные коды действительны', () => {
  for (let i = 0; i < 200; i += 1) assert.ok(isValidCode(generateCode()));
  assert.equal(generateCode(() => 0), 'ST-AAAAAA');
  assert.ok(isValidCode('ST-AB2C'));
  assert.ok(!isValidCode('ST-AB2CD'));
});

test('код нормализуется из любого ввода', () => {
  assert.equal(normalizeCode(' st-ab2c '), 'ST-AB2C');
  assert.equal(normalizeCode('ab2c'), 'ST-AB2C');
});

test('поиск ответа по коду', () => {
  const answers = { 'ST-AB2C': { text: 'ok' } };
  assert.deepEqual(findAnswer('st ab2c', answers), { text: 'ok' });
  assert.equal(findAnswer('ST-ZZZZ', answers), null);
});

test('в данных нет полей с персональными данными', async () => {
  const files = ['ladders', 'step0', 'meetings', 'answers'];
  for (const f of files) {
    const text = await readFile(new URL(`../data/${f}.json`, import.meta.url), 'utf8');
    assert.ok(!/phone|телефон|email|iin|иин/i.test(text), `${f}.json`);
  }
});
