// Проверка данных лестниц: настоящая (не тестовая) лестница обязана иметь источники,
// а зарплаты — быть целыми числами, min ≤ max, ступени — идти по годам по порядку.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { ladders } = JSON.parse(await readFile(new URL('../data/ladders.json', import.meta.url)));

test('у каждой лестницы есть ступени с годами по порядку и зарплатами min ≤ max', () => {
  for (const l of ladders) {
    assert.ok(l.steps.length >= 2, `${l.id}: мало ступеней`);
    let prevYear = -1;
    for (const s of l.steps) {
      assert.ok(s.yearsFrom > prevYear, `${l.id}: годы ступеней не по порядку`);
      prevYear = s.yearsFrom;
      for (const key of ['salaryAktobe', 'salaryAstana']) {
        const [min, max] = s[key];
        assert.ok(Number.isInteger(min) && Number.isInteger(max), `${l.id}/${s.title.ru}: ${key} не целые`);
        assert.ok(min > 0 && min <= max, `${l.id}/${s.title.ru}: ${key} min > max`);
      }
      assert.ok(s.title.ru && s.title.kk, `${l.id}: у ступени нет названия на двух языках`);
    }
  }
});

test('настоящая лестница (без test) показывает, откуда зарплаты', () => {
  for (const l of ladders.filter((x) => !x.test)) {
    assert.ok(Array.isArray(l.sources) && l.sources.length > 0, `${l.id}: нет источников`);
    for (const s of l.sources) {
      assert.match(s.url, /^https:\/\//, `${l.id}: источник без https-ссылки`);
      assert.ok(s.title && s.date, `${l.id}: у источника нет названия или даты`);
    }
    assert.ok(l.salaryNote?.ru && l.salaryNote?.kk, `${l.id}: нет пояснения, как считали (ru/kk)`);
  }
});
