import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { average, takeHome, monthlyLeft, stepAtYear, compareLadder, costsFromCities, averageLeft } from '../logic/compare.js';

const cities = JSON.parse(await readFile(new URL('../data/cities.json', import.meta.url)));

test('цифры городов: у каждой источник, https-ссылка, период и оба языка', () => {
  for (const m of cities.metrics) {
    assert.equal(typeof m.aktobe, 'number', m.id);
    assert.equal(typeof m.astana, 'number', m.id);
    assert.ok(m.label.ru && m.label.kk && m.period.ru && m.period.kk && m.source.ru && m.source.kk, m.id);
    const urls = Object.values(m.urls);
    assert.ok(urls.length > 0 && urls.every((u) => /^https:\/\//.test(u)), m.id);
  }
});

test('расходы для сравнения берутся из проверенных цифр', () => {
  const c = costsFromCities(cities);
  assert.deepEqual(c.aktobe, { rent: 130000, living: 59251 });
  assert.deepEqual(c.astana, { rent: 200000, living: 71498 });
  // средняя зарплата Актобе (БНС, III кв. 2026): 442 010 × 0,8 − 130 000 − 59 251
  assert.equal(averageLeft(cities, 'aktobe'), 353608 - 130000 - 59251);
});

const costs = { aktobe: { rent: 100000, living: 100000 }, astana: { rent: 200000, living: 100000 } };

test('среднее диапазона зарплаты', () => {
  assert.equal(average([200000, 300000]), 250000);
});

test('на руки ≈ 80%', () => {
  assert.equal(takeHome(500000), 400000);
});

test('остаток в месяц: на руки − аренда − расходы', () => {
  assert.equal(monthlyLeft(500000, costs.aktobe), 400000 - 100000 - 100000);
});

test('живёт с семьёй — аренда не вычитается', () => {
  assert.equal(monthlyLeft(500000, costs.aktobe, true), 400000 - 100000);
});

test('ступень по году работы', () => {
  const steps = [{ yearsFrom: 0, id: 'a' }, { yearsFrom: 3, id: 'b' }, { yearsFrom: 7, id: 'c' }];
  assert.equal(stepAtYear(steps, 0).id, 'a');
  assert.equal(stepAtYear(steps, 2).id, 'a');
  assert.equal(stepAtYear(steps, 3).id, 'b');
  assert.equal(stepAtYear(steps, 20).id, 'c');
});

const ladder = {
  steps: [
    { yearsFrom: 0, salaryAktobe: [500000, 500000], salaryAstana: [500000, 500000] },
    { yearsFrom: 5, salaryAktobe: [1000000, 1000000], salaryAstana: [1000000, 1000000] },
  ],
};

test('одинаковая зарплата, но аренда в Астане выше → выгоднее Актобе', () => {
  const r = compareLadder(ladder, costs);
  // Актобе: 5 лет × 12 × 200 000 + 5 лет × 12 × 600 000
  assert.equal(r.totals.aktobe, 5 * 12 * 200000 + 5 * 12 * 600000);
  assert.equal(r.totals.astana, 5 * 12 * 100000 + 5 * 12 * 500000);
  assert.equal(r.better, 'aktobe');
  assert.equal(r.difference, r.totals.aktobe - r.totals.astana);
});

test('если в Астане платят намного больше — честно показываем Астану', () => {
  const rich = { steps: [{ yearsFrom: 0, salaryAktobe: [300000, 300000], salaryAstana: [900000, 900000] }] };
  assert.equal(compareLadder(rich, costs).better, 'astana');
});

test('разница меньше 5% — «примерно одинаково»', () => {
  const near = { steps: [{ yearsFrom: 0, salaryAktobe: [500000, 500000], salaryAstana: [625000, 625000] }] };
  // Актобе: 400 000 − 200 000 = 200 000; Астана: 500 000 − 300 000 = 200 000
  assert.equal(compareLadder(near, costs).better, 'equal');
});
