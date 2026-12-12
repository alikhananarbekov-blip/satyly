import { test } from 'node:test';
import assert from 'node:assert/strict';
import { susScore, susLevel, summarizeTests, testsToTSV } from '../logic/sus.js';
import { computeStats } from '../logic/stats.js';

test('SUS: лучшие ответы = 100, худшие = 0, нейтральные = 50', () => {
  assert.equal(susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1]), 100);
  assert.equal(susScore([1, 5, 1, 5, 1, 5, 1, 5, 1, 5]), 0);
  assert.equal(susScore([3, 3, 3, 3, 3, 3, 3, 3, 3, 3]), 50);
  assert.equal(susScore([4, 2, 4, 2, 4, 2, 4, 2, 4, 2]), 75);
  assert.equal(susScore([5, 1, 5]), null);
  assert.equal(susScore([6, 1, 5, 1, 5, 1, 5, 1, 5, 1]), null);
  assert.equal(susLevel(75), 'ok');
  assert.equal(susLevel(85), 'great');
  assert.equal(susLevel(50), 'low');
});

test('итоги теста по раундам: успех, время, средний SUS', () => {
  const sessions = [
    { id: 'P1', round: 1, tasks: { t1: { result: 'ok', ms: 40000 }, t2: { result: 'fail', ms: 90000 }, t3: { result: 'hint', ms: 60000 } }, sus: [4, 2, 4, 2, 4, 2, 4, 2, 4, 2] },
    { id: 'P2', round: 1, tasks: { t1: { result: 'ok', ms: 20000 }, t2: { result: 'ok', ms: 30000 } }, sus: [3, 3, 3, 3, 3, 3, 3, 3, 3, 3] },
    { id: 'P3', round: 2, tasks: { t1: { result: 'ok', ms: 15000 } }, sus: [5, 1, 5, 1, 5, 1, 5, 1, 5, 1] },
  ];
  const [r1, r2] = summarizeTests(sessions);
  assert.equal(r1.people, 2);
  assert.equal(r1.sus, 62.5);
  assert.equal(r1.level, 'low');
  assert.deepEqual(r1.tasks.t1, { count: 2, success: 100, seconds: 30 });
  assert.deepEqual(r1.tasks.t2, { count: 2, success: 50, seconds: 30 }); // время «не справился» не считаем
  assert.deepEqual(r1.tasks.t3, { count: 1, success: 0, seconds: 60 });
  assert.equal(r2.sus, 100);
  const tsv = testsToTSV(sessions).split('\n');
  assert.equal(tsv.length, 4);
  assert.ok(tsv[1].startsWith('P1\t1\t'));
});

test('метрика из CSV формы: доля действий, «до/после», классы', () => {
  const csv = [
    'Отметка времени,Тип,Код,Лестница,Ступень,Текст',
    '13.12.2026 10:00:00,pulse,,,before,2',
    '13.12.2026 10:01:00,match,,"nurse,oil,chef",9,',
    '13.12.2026 10:05:00,question,ST-AB23,nurse,,"Сколько учиться?"',
    '13.12.2026 10:05:01,action,,nurse,,',
    '13.12.2026 10:09:00,pulse,,nurse,after,2→4',
    '13.12.2026 11:00:00,match,,"it-1c,finance,oil",10,',
    '13.12.2026 11:03:00,pulse,,it-1c,after,–→3',
    '13.12.2026 12:00:00,match,,"nurse,teacher,chef",9,',
  ].join('\n');
  const s = computeStats(csv);
  assert.equal(s.match, 3);
  assert.equal(s.action, 1);
  assert.equal(s.rate, 33);
  assert.equal(s.questions, 1);
  assert.deepEqual(s.grades, { 9: 2, 10: 1 });
  assert.deepEqual(s.topLadders, { nurse: 2, 'it-1c': 1 });
  assert.deepEqual(s.pulse, { before: 2, beforeN: 1, after: 3.5, afterN: 2, change: 2, pairsN: 1 });
  assert.equal(s.first, '13.12.2026 10:00:00');
  assert.equal(computeStats('a,b\n1,2').error, 'no-type');
});
