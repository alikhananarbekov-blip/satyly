// Метрика для команды: разбор CSV с ответами Google Form (Файл → Скачать → CSV).
// Файл разбирается прямо в браузере и никуда не отправляется.
// Главная метрика: доля школьников, получивших подбор (match), которые сделали
// реальное действие (action — первый вопрос или запись на встречу с этого телефона).

import { parseCSV, toObjects } from './sheet.js';

// Колонки формы ищем по названию: «Тип» / «Type» и т.д.
function columns(row) {
  const keys = Object.keys(row || {});
  const find = (...names) => keys.find((k) => names.some((n) => k.includes(n))) ?? null;
  return {
    type: find('тип', 'type', 'түр'),
    ladder: find('лестниц', 'ladder', 'баспалдақ'),
    step: find('ступен', 'step', 'саты'),
    text: find('текст', 'text', 'мәтін'),
    time: find('отметка', 'timestamp', 'время', 'уақыт'),
  };
}

const round1 = (n) => Math.round(n * 10) / 10;
const avg = (list) => (list.length ? round1(list.reduce((s, x) => s + x, 0) / list.length) : null);
const countBy = (list) => list.reduce((m, x) => ({ ...m, [x]: (m[x] || 0) + 1 }), {});

export function computeStats(csvText) {
  const rows = toObjects(parseCSV(csvText));
  if (!rows.length) return null;
  const col = columns(rows[0]);
  if (!col.type) return { error: 'no-type' };
  const get = (row, key) => (col[key] ? String(row[col[key]] ?? '').trim() : '');
  const of = (type) => rows.filter((r) => get(r, 'type') === type);

  const match = of('match');
  const action = of('action');

  const before = of('pulse').filter((r) => get(r, 'step') === 'before').map((r) => Number(get(r, 'text'))).filter((n) => n >= 1 && n <= 5);
  const afterRows = of('pulse').filter((r) => get(r, 'step') === 'after').map((r) => get(r, 'text'));
  const after = afterRows.map((v) => Number(v.split('→').pop())).filter((n) => n >= 1 && n <= 5);
  const pairs = afterRows
    .map((v) => v.split('→').map(Number))
    .filter(([b, a]) => b >= 1 && b <= 5 && a >= 1 && a <= 5)
    .map(([b, a]) => a - b);

  const topLadders = countBy(match.map((r) => get(r, 'ladder').split(',')[0]).filter(Boolean));
  const asked = countBy(of('question').map((r) => get(r, 'ladder')).filter(Boolean));
  const times = rows.map((r) => get(r, 'time')).filter(Boolean);

  return {
    rows: rows.length,
    first: times[0] ?? null,
    last: times.at(-1) ?? null,
    match: match.length,
    action: action.length,
    rate: match.length ? Math.round((action.length / match.length) * 100) : null,
    questions: of('question').length,
    meetings: of('meeting').length,
    plan: of('plan').length,
    step0: of('step0').length,
    share: of('share').length,
    experts: of('expert').length,
    grades: countBy(match.map((r) => get(r, 'step')).filter(Boolean)),
    topLadders,
    asked,
    pulse: {
      before: avg(before), beforeN: before.length,
      after: avg(after), afterN: after.length,
      change: avg(pairs), pairsN: pairs.length,
    },
  };
}
