// Разбор текста «о себе» прямо на телефоне — без сервера и без нейросети.
// Школьник пишет своими словами («собираю роботов, не люблю математику»),
// а мы по словарю data/interests.json находим сферы и лестницы.
// Текст никуда не отправляется, а каждое совпадение можно показать и объяснить.
//
// Три приёма:
//   1. Основы слов: «машин» находит «машины», «машинами». Основа из 1–3 букв
//      или с «!» в конце сравнивается только целиком: «ит», «готовить!».
//   2. Опечатки: в основе от 7 букв прощаем одну ошибку
//      («компютер», «матиматика»). Первая и последняя буквы основы должны совпасть.
//   3. Отрицания: «не люблю математику», «математика ұнамайды» — сфера идёт в минус.
//      Фраза делится на части по запятым и словам «но», «а», «бірақ»…;
//      отрицание действует только внутри своей части.

const WORD = /[a-zа-яәғқңөұүһі0-9]+/g;
// С какой длины основы прощаем опечатку. Короче нельзя: «готовлюсь» на одну букву от «готовк».
const FUZZY_MIN = 7;

export function normalize(text) {
  return String(text ?? '').toLowerCase().replace(/ё/g, 'е');
}

export const splitWords = (text) => normalize(text).match(WORD) || [];

// Расстояние Дамерау — Левенштейна (сколько букв поменять, вставить, удалить или переставить)
export function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j += 1) d[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

// Слово похоже на основу с одной опечаткой: сравниваем начало слова длиной ±1 от основы.
// Последняя буква должна совпасть: в русском меняется именно конец основы
// («проводить» ≠ «проводк», «здорово» ≠ «здоровь»), а опечатки обычно в середине («компютер»).
function closeTo(word, stem) {
  for (let len = stem.length - 1; len <= stem.length + 1 && len <= word.length; len += 1) {
    const start = word.slice(0, len);
    if (start.at(-1) === stem.at(-1) && editDistance(start, stem) <= 1) return true;
  }
  return false;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isExact = (stem) => stem.endsWith('!') || stem.length <= 3;
const clean = (stem) => normalize(stem).replace(/!$/, '');
const matches = (word, stem, exact) => (exact ? word === stem : word.startsWith(stem));

// Словарь готовим один раз: делим на отдельные основы и сочетания слов
const compiled = new WeakMap();
function compile(dict) {
  if (compiled.has(dict)) return compiled.get(dict);
  const single = [];
  const phrases = [];
  dict.keywords.forEach((entry, id) => {
    for (const raw of entry.words) {
      const stem = clean(raw);
      const item = { id, stem, exact: isExact(raw), tags: entry.tags || [], ladders: entry.ladders || [], gap: entry.gap || null };
      if (stem.includes(' ')) phrases.push({ ...item, re: new RegExp(`(?:^| )${escapeRe(stem)}`) });
      else single.push(item);
    }
  });
  const neg = dict.negation;
  const split = new RegExp([
    '[.,;:!?()\\n]+',
    '\\s[-–—]\\s',
    `\\s(?:${neg.split.map(escapeRe).join('|')})\\s`,
    `\\s(?=(?:${neg.splitBefore.map(escapeRe).join('|')})\\s)`,
  ].join('|'));
  const result = {
    single,
    phrases,
    split,
    ignore: neg.ignore.map((p) => p.split(' ')),
    before: new Set(neg.before),
    likes: neg.likes,
    clause: neg.clause.map((m) => ({ stem: clean(m), exact: isExact(m) })),
    unsure: (dict.unsure || []).map((u) => normalize(u)),
  };
  compiled.set(dict, result);
  return result;
}

// Какие слова части фразы отрицаются. Возвращает функцию: номер слова → да/нет
function negationScope(words, c) {
  const ignored = new Set();
  for (const phrase of c.ignore) {
    for (let i = 0; i + phrase.length <= words.length; i += 1) {
      if (phrase.every((p, k) => words[i + k] === p)) phrase.forEach((_, k) => ignored.add(i + k));
    }
  }
  let whole = false;
  let from = Infinity;
  words.forEach((w, i) => {
    if (ignored.has(i)) return;
    if (c.clause.some((m) => matches(w, m.stem, m.exact))) whole = true;
    if (c.before.has(w)) {
      // «не нравится», «не очень люблю» — отрицается вся часть: «математика мне не нравится»
      const next = words.slice(i + 1, i + 3);
      if (next.some((n) => c.likes.some((l) => n.startsWith(l)))) whole = true;
      else from = Math.min(from, i + 1); // «не математика», «без химии» — только то, что после
    }
  });
  return (index) => whole || index >= from;
}

function findStems(word, list) {
  const exact = list.filter((s) => matches(word, s.stem, s.exact));
  if (exact.length) return { items: exact, fuzzy: false };
  if (word.length < FUZZY_MIN - 1) return null;
  const fuzzy = list.filter((s) => !s.exact && s.stem.length >= FUZZY_MIN && s.stem[0] === word[0] && closeTo(word, s.stem));
  return fuzzy.length ? { items: fuzzy, fuzzy: true } : null;
}

// Итог по сферам и лестницам: разные слова «за» минус слова «против».
// Сфера: от −1 до +2, лестница: от −1 до +1 — чтобы одно слово, повторённое 10 раз, не перевешивало анкету.
// «Против» у слова с несколькими сферами («химия» → медицина и техника) — слабое:
// оно не гасит сферу, которую школьник прямо назвал «за».
// «Люблю машины, не люблю химию» → техника остаётся, медицина уходит в минус.
function summarize(hits) {
  const groups = new Map();
  const add = (key, word, kind) => {
    if (!groups.has(key)) groups.set(key, { pos: new Set(), neg: new Set(), weak: new Set() });
    groups.get(key)[kind].add(word);
  };
  for (const hit of hits) {
    const side = (count) => (!hit.negative ? 'pos' : count > 1 ? 'weak' : 'neg');
    hit.tags.forEach((t) => add(`tag:${t}`, hit.word, side(hit.tags.length)));
    hit.ladders.forEach((l) => add(`ladder:${l}`, hit.word, side(hit.ladders.length)));
  }
  const tags = {};
  const ladders = {};
  const words = {};
  for (const [key, { pos, neg, weak }] of groups) {
    const [kind, id] = key.split(':');
    const max = kind === 'tag' ? 2 : 1;
    const against = pos.size > 0 ? neg.size : neg.size + weak.size;
    const value = Math.max(-1, Math.min(max, pos.size - against));
    if (value === 0) continue;
    (kind === 'tag' ? tags : ladders)[id] = value;
    words[key] = [...(value > 0 ? pos : new Set([...neg, ...weak]))];
  }
  return { tags, ladders, words };
}

// Главная функция. Возвращает:
//   hits    — каждое найденное слово: { word, tags, ladders, negative, fuzzy }
//   tags    — { tech: 2, numbers: -1 }   сферы из анкеты
//   ladders — { chef: 1 }                 прямо названные профессии
//   words   — { 'tag:tech': ['машины'] } какие слова привели к сфере (для объяснения)
//   gaps    — { sport: ['футбол'] }       сферы, для которых отдельной лестницы пока нет:
//                                         сайт честно говорит об этом и показывает ближайшие по tags
//   unsure  — true, если школьник пишет «не знаю, кем быть»: это нормальный ответ, подбор идёт по анкете
export function analyzeText(text, dict) {
  const hits = [];
  const source = normalize(text).trim();
  if (!source || !dict) return { hits, tags: {}, ladders: {}, words: {}, gaps: {}, unsure: false };
  const c = compile(dict);

  for (const part of source.split(c.split)) {
    const words = part.match(WORD);
    if (!words) continue;
    const isNegative = negationScope(words, c);
    const seen = new Set();
    const add = (word, index, item, fuzzy) => {
      const key = `${index}|${item.id}`;
      if (seen.has(key)) return;
      seen.add(key);
      hits.push({ word, tags: item.tags, ladders: item.ladders, gap: item.gap, negative: isNegative(index), fuzzy });
    };

    words.forEach((word, i) => {
      const found = findStems(word, c.single);
      if (found) found.items.forEach((item) => add(word, i, item, found.fuzzy));
    });

    const joined = words.join(' ');
    for (const phrase of c.phrases) {
      const m = phrase.re.exec(joined);
      if (!m) continue;
      const start = m.index + (m[0].startsWith(' ') ? 1 : 0);
      const index = joined.slice(0, start).split(' ').length - 1;
      const shown = words.slice(index, index + phrase.stem.split(' ').length).join(' ');
      add(shown, index, phrase, false);
    }
  }

  const gaps = {};
  for (const hit of hits) {
    if (!hit.gap || hit.negative) continue;
    (gaps[hit.gap] ||= []).includes(hit.word) || gaps[hit.gap].push(hit.word);
  }
  const flat = ` ${(source.match(WORD) || []).join(' ')}`;
  const unsure = c.unsure.some((u) => flat.includes(` ${u}`));
  return { hits, ...summarize(hits), gaps, unsure };
}

// Нашёл ли текст хоть одну сферу или профессию «за»
export function hasPositive(result) {
  if (!result) return false;
  return [...Object.values(result.tags), ...Object.values(result.ladders)].some((v) => v > 0);
}
