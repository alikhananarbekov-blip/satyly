// Подбор лестниц под ответы школьника.
// Прозрачные правила вместо ИИ: каждое очко можно объяснить.
//   совпадение интереса   +3 за каждый
//   совпадение ценности   +2
//   совпадение типа учёбы +1
// Текст «о себе» (answers.text — результат analyzeText из logic/text.js):
//   сфера лестницы найдена в тексте     +2 за каждое слово (не больше +4 на сферу)
//   профессия этой лестницы названа     +4
//   сфера / профессия «не нравится»     −3 / −5

export const INTERESTS = ['tech', 'people', 'medicine', 'numbers', 'it', 'creative', 'business'];
export const VALUES = ['money', 'stability', 'interest'];
export const STUDY = ['college', 'university', 'any'];

export function scoreLadder(answers, ladder) {
  const interests = new Set(answers.interests || []);
  const reasons = [];
  let score = 0;

  const common = ladder.interests.filter((tag) => interests.has(tag));
  if (common.length > 0) {
    score += common.length * 3;
    reasons.push({ type: 'interest', tags: common });
  }
  const text = answers.text;
  if (text) {
    const words = new Set();
    for (const tag of ladder.interests) {
      const v = text.tags[tag] || 0;
      if (v > 0) { score += 2 * v; text.words[`tag:${tag}`].forEach((w) => words.add(w)); }
      if (v < 0) score -= 3;
    }
    const direct = text.ladders[ladder.id] || 0;
    if (direct > 0) { score += 4; text.words[`ladder:${ladder.id}`].forEach((w) => words.add(w)); }
    if (direct < 0) score -= 5;
    if (words.size > 0) reasons.push({ type: 'text', words: [...words].slice(0, 3) });
  }
  if (answers.value && ladder.values.includes(answers.value)) {
    score += 2;
    reasons.push({ type: 'value', value: answers.value });
  }
  if (answers.study && answers.study !== 'any' && ladder.education.includes(answers.study)) {
    score += 1;
    reasons.push({ type: 'study', value: answers.study });
  }
  return { score, reasons };
}

export function matchLadders(answers, ladders, limit = 3) {
  return ladders
    .map((ladder, index) => ({ ladder, index, ...scoreLadder(answers, ladder) }))
    // при равенстве очков сохраняем порядок из файла данных — результат всегда одинаковый
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit);
}
