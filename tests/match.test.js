import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { matchLadders, scoreLadder } from '../logic/match.js';

const { ladders } = JSON.parse(await readFile(new URL('../data/ladders.json', import.meta.url)));

test('интерес «медицина» поднимает медицинскую лестницу на первое место', () => {
  const [first] = matchLadders({ interests: ['medicine'], value: 'stability', study: 'college' }, ladders);
  assert.equal(first.ladder.id, 'nurse');
});

test('интерес «IT» + деньги → IT-лестница первой', () => {
  const [first] = matchLadders({ interests: ['it'], value: 'money', study: 'any' }, ladders);
  assert.equal(first.ladder.id, 'it-1c');
});

test('всегда возвращает ровно 3 лестницы без повторов', () => {
  const result = matchLadders({ interests: ['tech'], value: 'money', study: 'any' }, ladders);
  assert.equal(result.length, 3);
  assert.equal(new Set(result.map((r) => r.ladder.id)).size, 3);
});

test('результат одинаковый при повторном вызове (детерминированность)', () => {
  const answers = { interests: ['people'], value: 'interest', study: 'university' };
  const a = matchLadders(answers, ladders).map((r) => r.ladder.id);
  const b = matchLadders(answers, ladders).map((r) => r.ladder.id);
  assert.deepEqual(a, b);
});

test('каждая причина подбора объяснима', () => {
  const { score, reasons } = scoreLadder(
    { interests: ['it', 'numbers'], value: 'money', study: 'college' },
    { interests: ['it', 'numbers'], values: ['money'], education: ['college'] },
  );
  assert.equal(score, 3 * 2 + 2 + 1);
  assert.deepEqual(reasons.map((r) => r.type), ['interest', 'value', 'study']);
});

test('«пока не знаю» про учёбу не даёт очков', () => {
  const { score } = scoreLadder({ interests: [], value: null, study: 'any' }, { interests: ['it'], values: [], education: ['college'] });
  assert.equal(score, 0);
});
