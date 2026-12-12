import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCSV, toObjects, answersFromCSV, meetingsFromCSV, parseDate, mergeMeetings } from '../logic/sheet.js';
import { enqueue, flush, OUTBOX_LIMIT } from '../logic/outbox.js';

test('CSV: кавычки, запятые и переносы строк внутри ячейки', () => {
  const rows = parseCSV('a,b\r\n"x, y","он сказал ""да""\nи ушёл"\n\n');
  assert.deepEqual(rows, [['a', 'b'], ['x, y', 'он сказал "да"\nи ушёл']]);
  assert.deepEqual(toObjects(parseCSV(' Code ,TEXT_RU\nst-ab12,Привет')), [{ code: 'st-ab12', text_ru: 'Привет' }]);
});

test('ответы: только одобренные модератором и с правильным кодом', () => {
  const csv = [
    'code,approved,role_ru,role_kk,text_ru,text_kk',
    'st-ab23,да,Инженер,Инженер,Учи физику,Физиканы оқы',
    'ST-CD45,,Инженер,,Ещё не проверено,',
    'ST-EF6?,да,,,Плохой код,',
    'ST-GH78,иә,,,Только русский,',
  ].join('\n');
  const answers = answersFromCSV(csv);
  assert.deepEqual(Object.keys(answers), ['ST-AB23', 'ST-GH78']);
  assert.deepEqual(answers['ST-AB23'].text, { ru: 'Учи физику', kk: 'Физиканы оқы' });
  assert.deepEqual(answers['ST-GH78'].text, { ru: 'Только русский' });
  assert.equal(answers['ST-GH78'].role.ru, 'Специалист из Актобе');
});

test('встречи: дата в двух форматах, неизвестная лестница и не-https ссылка отбрасываются', () => {
  assert.equal(parseDate('2026-12-13 18:00'), '2026-12-13T18:00:00+05:00');
  assert.equal(parseDate('13.12.2026 9:05:00'), '2026-12-13T09:05:00+05:00');
  assert.equal(parseDate('завтра'), null);
  const csv = [
    'id,ladder,date,minutes,role_ru,role_kk,url',
    'm1,it-1c,14.12.2026 18:00,30,Программист,,https://meet.example/abc',
    'm2,nope,14.12.2026 18:00,30,,,',
    'm3,nurse,2026-12-15 17:00,,Медсестра,,javascript:alert(1)',
  ].join('\n');
  const list = meetingsFromCSV(csv, ['it-1c', 'nurse']);
  assert.deepEqual(list.map((m) => m.id), ['m1', 'm3']);
  assert.equal(list[0].url, 'https://meet.example/abc');
  assert.equal(list[1].url, '');
  assert.equal(list[1].minutes, 20);
  const merged = mergeMeetings([{ id: 'm1', old: true }, { id: 'demo' }], list);
  assert.deepEqual(merged.map((m) => m.id), ['demo', 'm1', 'm3']);
});

test('очередь: без сети ничего не теряется и уходит по порядку', async () => {
  let q = [];
  q = enqueue(q, { type: 'question', code: 'ST-AAAA' }, 1);
  q = enqueue(q, { type: 'match' }, 2);
  q = enqueue(q, { type: 'question', code: 'ST-BBBB' }, 3);

  const offline = await flush(q, async () => { throw new Error('offline'); });
  assert.equal(offline.sent.length, 0);
  assert.equal(offline.left.length, 3);

  const got = [];
  let calls = 0;
  const flaky = await flush(q, async (p) => { calls += 1; if (calls === 2) throw new Error('lost'); got.push(p); });
  assert.deepEqual(got.map((p) => p.code), ['ST-AAAA']);
  assert.equal(flaky.left[0].payload.type, 'match');

  const online = await flush(flaky.left, async (p) => { got.push(p); });
  assert.equal(online.left.length, 0);
  assert.deepEqual(got.map((p) => p.code ?? p.type), ['ST-AAAA', 'match', 'ST-BBBB']);
});

test('очередь: при переполнении выбрасывается статистика, а не вопросы', () => {
  let q = [];
  q = enqueue(q, { type: 'question', code: 'ST-KEEP' });
  for (let i = 0; i < OUTBOX_LIMIT + 10; i += 1) q = enqueue(q, { type: 'match', n: i });
  assert.equal(q.length, OUTBOX_LIMIT);
  assert.equal(q[0].payload.code, 'ST-KEEP');
  assert.equal(q.at(-1).payload.n, OUTBOX_LIMIT + 9);
});
