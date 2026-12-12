import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeProgress, decodeProgress, mergeProgress } from '../logic/transfer.js';

const known = {
  ladderIds: ['it-1c', 'nurse', 'oil'],
  meetingIds: ['demo-it'],
  interests: ['tech', 'it', 'medicine'],
  values: ['money', 'stability', 'interest'],
  study: ['college', 'university', 'any'],
};

const state = {
  answers: { grade: 9, interests: ['it', 'tech'], value: 'money', study: 'college', about: 'люблю роботов, математика ұнамайды' },
  plan: { ladderId: 'it-1c', step0: true },
  myCodes: [{ code: 'ST-AB23', ladderId: 'it-1c', date: '2026-12-12T10:00:00.000Z', status: 'sent' }],
  joined: ['demo-it'],
  shared: ['it-1c'],
  withFamily: true,
  lang: 'kk',
};

test('перенос туда и обратно: всё на месте, кириллица и казахский не ломаются, ссылка без лишних символов', () => {
  const data = encodeProgress(state);
  assert.match(data, /^[A-Za-z0-9_-]+$/);
  const back = decodeProgress(data, known);
  assert.deepEqual(back.answers, state.answers);
  assert.deepEqual(back.plan, state.plan);
  assert.deepEqual(back.myCodes, [{ code: 'ST-AB23', ladderId: 'it-1c', date: '2026-12-12T10:00:00.000Z' }]);
  assert.deepEqual(back.joined, ['demo-it']);
  assert.deepEqual(back.shared, ['it-1c']);
  assert.equal(back.withFamily, true);
  assert.equal(back.lang, 'kk');
});

test('испорченная или чужая ссылка не принимается', () => {
  assert.equal(decodeProgress('', known), null);
  assert.equal(decodeProgress('не base64!', known), null);
  assert.equal(decodeProgress('abc', known), null);
  const wrongVersion = Buffer.from(JSON.stringify({ v: 99 })).toString('base64url');
  assert.equal(decodeProgress(wrongVersion, known), null);
});

test('лишнее из ссылки отбрасывается: неверные коды, несуществующие лестницы, чужие поля', () => {
  const evil = Buffer.from(JSON.stringify({
    v: 1,
    a: { grade: 9, interests: ['it', 'hack', 'it'], value: 'power', study: 'x', about: 'a'.repeat(1000), name: 'Иван' },
    p: { ladderId: 'nope' },
    c: [{ code: 'ST-AB23', ladderId: 'it-1c' }, { code: 'ST-AB23', ladderId: 'it-1c' }, { code: 'DROP TABLE', ladderId: 'it-1c' }, { code: 'ST-ZZ99', ladderId: 'nope' }],
    j: ['demo-it', 'other'],
    s: ['nurse', 'nope'],
    l: 'en',
  })).toString('base64url');
  const r = decodeProgress(evil, known);
  assert.deepEqual(r.answers, { grade: 9, interests: ['it'], value: null, study: 'any', about: 'a'.repeat(300) });
  assert.equal(r.plan, null);
  assert.deepEqual(r.myCodes.map((c) => c.code), ['ST-AB23']);
  assert.deepEqual(r.joined, ['demo-it']);
  assert.deepEqual(r.shared, ['nurse']);
  assert.equal(r.lang, null);
});

test('соединение с тем, что уже есть на телефоне: коды и записи объединяются, ничего не теряется', () => {
  const current = { answers: null, plan: { ladderId: 'oil', step0: false }, myCodes: [{ code: 'ST-QQ22', ladderId: 'oil', status: 'sent' }], joined: [], shared: ['oil'], lang: 'ru' };
  const incoming = decodeProgress(encodeProgress(state), known);
  const m = mergeProgress(current, incoming);
  assert.deepEqual(m.answers, state.answers);
  assert.deepEqual(m.plan, state.plan);
  assert.deepEqual(m.myCodes.map((c) => c.code).sort(), ['ST-AB23', 'ST-QQ22']);
  assert.deepEqual(m.shared.sort(), ['it-1c', 'oil']);
  assert.equal(m.lang, 'kk');
});
