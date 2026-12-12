// Режим теста для команды: SUS (System Usability Scale, Brooke 1996) и итоги по раундам.
// 10 утверждений, ответ 1–5. Нечётные — «хорошие» (балл = ответ − 1),
// чётные — «плохие» (балл = 5 − ответ). Сумма × 2,5 → от 0 до 100. Средний SUS ≈ 68.

export const TASKS = ['t1', 't2', 't3'];
export const RESULTS = ['ok', 'hint', 'fail'];

export function susScore(answers) {
  if (!Array.isArray(answers) || answers.length !== 10) return null;
  if (answers.some((a) => !Number.isInteger(a) || a < 1 || a > 5)) return null;
  const sum = answers.reduce((s, a, i) => s + (i % 2 === 0 ? a - 1 : 5 - a), 0);
  return sum * 2.5;
}

// Оценка по общепринятой шкале: ниже 68 — ниже среднего, от 80,3 — отлично
export function susLevel(score) {
  if (score == null) return null;
  if (score >= 80.3) return 'great';
  if (score >= 68) return 'ok';
  return 'low';
}

const round1 = (n) => Math.round(n * 10) / 10;
const avg = (list) => (list.length ? list.reduce((s, x) => s + x, 0) / list.length : null);

// sessions: [{ id, round, tasks: { t1: { result, ms } }, sus: [10 чисел] }]
// Итог по каждому раунду: сколько человек, средний SUS, по каждой задаче — доля успеха и среднее время
export function summarizeTests(sessions) {
  const rounds = [...new Set(sessions.map((s) => s.round))].sort((a, b) => a - b);
  return rounds.map((round) => {
    const list = sessions.filter((s) => s.round === round);
    const scores = list.map((s) => susScore(s.sus)).filter((x) => x != null);
    const tasks = Object.fromEntries(TASKS.map((task) => {
      const done = list.map((s) => s.tasks?.[task]).filter((x) => x && x.result);
      const ok = done.filter((x) => x.result === 'ok').length;
      const times = done.filter((x) => x.result !== 'fail' && x.ms > 0).map((x) => x.ms / 1000);
      return [task, {
        count: done.length,
        success: done.length ? Math.round((ok / done.length) * 100) : null,
        seconds: times.length ? Math.round(avg(times)) : null,
      }];
    }));
    const sus = scores.length ? round1(avg(scores)) : null;
    return { round, people: list.length, sus, level: susLevel(sus), tasks };
  });
}

// Таблица для журнала тестов (вставляется в Google Таблицу или Word): поля через табуляцию
export function testsToTSV(sessions, taskNames = TASKS) {
  const head = ['Участник', 'Раунд', 'Класс', 'Телефон', 'Язык', 'Дата',
    ...taskNames.flatMap((n) => [`${n}: результат`, `${n}: сек`]), 'SUS', 'Заметки'];
  const rows = sessions.map((s) => [
    s.id, s.round, s.grade ?? '', s.device ?? '', s.lang ?? '', s.date ?? '',
    ...TASKS.flatMap((task) => [s.tasks?.[task]?.result ?? '', s.tasks?.[task]?.ms ? Math.round(s.tasks[task].ms / 1000) : '']),
    susScore(s.sus) ?? '', (s.notes ?? '').replace(/\s+/g, ' '),
  ]);
  return [head, ...rows].map((r) => r.join('\t')).join('\n');
}
