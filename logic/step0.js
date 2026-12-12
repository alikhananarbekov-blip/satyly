// «Ступень 0»: что школьник может сделать в Актобе уже сейчас, по возрасту и сфере.

// Примерный возраст по классу: 8 класс ≈ 14 лет.
export function ageFromGrade(grade) {
  return Number(grade) + 6;
}

// opportunity.tags может содержать 'any' — подходит всем сферам.
export function pickStepZero(opportunities, { grade, tags }, limit = 3) {
  const age = ageFromGrade(grade);
  const wanted = new Set(tags || []);

  return opportunities
    .filter((o) => age >= o.minAge && age <= (o.maxAge ?? 99))
    .map((o, index) => {
      const matches = o.tags.filter((t) => wanted.has(t)).length;
      // своя сфера важнее, чем «подходит всем»
      const score = matches * 2 + (o.tags.includes('any') ? 1 : 0);
      return { o, index, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((x) => x.o);
}
