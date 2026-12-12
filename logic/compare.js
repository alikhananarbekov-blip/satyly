// Сравнение «Актобе или Астана» по всей лестнице.
// Считаем, сколько остаётся в месяц после налогов, аренды и базовых расходов,
// и сколько накопится за N лет, если человек поднимается по ступеням.

// Упрощение: «на руки» ≈ 80% от начисленной зарплаты
// (пенсионный взнос 10% + ИПН ~10% с остатка + мелкие взносы). Написано в README.
export const TAKE_HOME_RATE = 0.8;

export function average([min, max]) {
  return Math.round((min + max) / 2);
}

export function takeHome(salary) {
  return Math.round(salary * TAKE_HOME_RATE);
}

// city = { rent, living }. withFamily = живёт с семьёй, аренда не нужна.
export function monthlyLeft(salary, city, withFamily = false) {
  const rent = withFamily ? 0 : city.rent;
  return takeHome(salary) - rent - city.living;
}

// Расходы для сравнения из data/cities.json: аренда (Krisha.kz) и прожиточный минимум (БНС)
export function costsFromCities(cities) {
  const value = (id, city) => {
    const metric = cities.metrics.find((m) => m.id === id);
    if (!metric || typeof metric[city] !== 'number') throw new Error(`cities.json: нет ${id}.${city}`);
    return metric[city];
  };
  return {
    aktobe: { rent: value('rent', 'aktobe'), living: value('living', 'aktobe') },
    astana: { rent: value('rent', 'astana'), living: value('living', 'astana') },
  };
}

// Сколько остаётся при средней зарплате города: на руки − аренда − минимум
export function averageLeft(cities, city) {
  const salary = cities.metrics.find((m) => m.id === 'salary')[city];
  return monthlyLeft(salary, costsFromCities(cities)[city]);
}

// Ступень, на которой человек находится на году работы `year` (0 = первый год).
export function stepAtYear(steps, year) {
  let current = steps[0];
  for (const step of steps) {
    if (step.yearsFrom <= year) current = step;
  }
  return current;
}

// options.aktobeWithFamily — в Актобе живёт с родителями (частый случай, если остаться дома).
export function compareLadder(ladder, costs, options = {}) {
  const years = options.years ?? 10;
  const withFamily = Boolean(options.aktobeWithFamily);

  const steps = ladder.steps.map((step) => {
    const salaryAktobe = average(step.salaryAktobe);
    const salaryAstana = average(step.salaryAstana);
    return {
      yearsFrom: step.yearsFrom,
      title: step.title,
      aktobe: { salary: salaryAktobe, left: monthlyLeft(salaryAktobe, costs.aktobe, withFamily) },
      astana: { salary: salaryAstana, left: monthlyLeft(salaryAstana, costs.astana, false) },
    };
  });

  let aktobe = 0;
  let astana = 0;
  for (let year = 0; year < years; year += 1) {
    const step = stepAtYear(steps, year);
    aktobe += step.aktobe.left * 12;
    astana += step.astana.left * 12;
  }

  const difference = aktobe - astana;
  const scale = Math.max(Math.abs(aktobe), Math.abs(astana), 1);
  // разница меньше 5% — честно говорим «примерно одинаково»
  let better = 'equal';
  if (Math.abs(difference) >= scale * 0.05) better = difference > 0 ? 'aktobe' : 'astana';

  return { years, steps, totals: { aktobe, astana }, better, difference: Math.abs(difference) };
}
