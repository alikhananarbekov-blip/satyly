import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { analyzeText, hasPositive, editDistance } from '../logic/text.js';
import { matchLadders, INTERESTS } from '../logic/match.js';

const dict = JSON.parse(await readFile(new URL('../data/interests.json', import.meta.url)));
const { ladders } = JSON.parse(await readFile(new URL('../data/ladders.json', import.meta.url)));
const read = (text) => analyzeText(text, dict);

test('словарь ссылается только на настоящие сферы и лестницы', () => {
  const ids = new Set(ladders.map((l) => l.id));
  for (const entry of dict.keywords) {
    for (const tag of entry.tags || []) assert.ok(INTERESTS.includes(tag), `нет сферы ${tag}`);
    for (const id of entry.ladders || []) assert.ok(ids.has(id), `нет лестницы ${id}`);
  }
});

test('разные формы слова: «машины», «машинами» → техника', () => {
  assert.equal(read('люблю машины').tags.tech, 1);
  assert.equal(read('вожусь с машинами и моторами').tags.tech, 2);
});

test('опечатки прощаются: «компютер», «матиматика», «програмирование»', () => {
  assert.ok(read('сижу за компютером').tags.it > 0);
  assert.ok(read('люблю матиматику').tags.numbers > 0);
  assert.ok(read('нравится програмирование').tags.it > 0);
  assert.equal(editDistance('компютер', 'компьютер'), 1);
});

test('частые слова не дают ложных совпадений', () => {
  for (const phrase of ['хочу работать', 'готовлюсь к экзаменам', 'было бы здорово', 'люблю проводить время с друзьями', 'собираюсь поступать', 'учиться в колледже', 'хочу закончить школу', 'такая судьба', 'люблю поездки с семьей', 'бегаю по утрам']) {
    assert.deepEqual(read(phrase).hits, [], phrase);
  }
});

test('отрицание: «не люблю математику» и «математика мне не нравится»', () => {
  assert.equal(read('не люблю математику').tags.numbers, -1);
  assert.equal(read('математика мне не нравится').tags.numbers, -1);
  assert.equal(read('химия скучная').tags.medicine, -1);
});

test('отрицание действует только на свою часть фразы', () => {
  const a = read('люблю машины и не люблю математику');
  assert.equal(a.tags.tech, 1);
  assert.equal(a.tags.numbers, -1);
  const b = read('не математика, а рисование');
  assert.equal(b.tags.numbers, -1);
  assert.equal(b.tags.creative, 1);
  assert.equal(read('не только машины, но и роботы').tags.tech, 2);
});

test('«не люблю химию» не отменяет названную технику', () => {
  // «химия» относится и к медицине, и к технике: такое «против» не гасит прямое «за»
  const r = read('люблю разбирать машины и играть в майнкрафт, не люблю химию');
  assert.equal(r.tags.tech, 1);
  assert.equal(r.tags.medicine, -1);
  assert.equal(r.tags.it, 1);
  // без слов «за» нелюбовь к химии по-прежнему опускает обе сферы
  assert.equal(read('не люблю химию').tags.tech, -1);
  // однозначное «против» гасит «за» как раньше
  assert.equal(read('люблю машины, но не люблю ремонт').tags.tech, undefined);
});

test('казахский: «көлік жөндеймін», «математика ұнамайды»', () => {
  assert.ok(read('көлік жөндеймін').tags.tech > 0);
  const r = read('сурет саламын, бірақ математика ұнамайды');
  assert.equal(r.tags.creative, 1);
  assert.equal(r.tags.numbers, -1);
  assert.ok(read('тамақ пісіргенді ұнатамын').ladders.chef > 0);
});

test('названная профессия ведёт прямо к лестнице', () => {
  assert.equal(read('хочу стать поваром').ladders.chef, 1);
  assert.equal(read('мечтаю работать медсестрой').ladders.nurse, 1);
  assert.equal(read('веду тикток и снимаю видео').ladders.marketing, 1);
});

test('пустой текст и текст без знакомых слов ничего не дают', () => {
  assert.equal(hasPositive(read('')), false);
  assert.equal(hasPositive(read('люблю погулять')), false);
  assert.equal(hasPositive(read('не люблю математику')), false);
  assert.equal(hasPositive(read('люблю роботов')), true);
});

test('одно слово, повторённое много раз, не перевешивает анкету', () => {
  assert.equal(read('роботы роботы роботы роботы').tags.tech, 1);
});

test('только текст «о себе» подбирает лестницу и объясняет почему', () => {
  const text = read('хочу стать поваром, люблю печь торты');
  const [first] = matchLadders({ interests: [], value: null, study: 'any', text }, ladders);
  assert.equal(first.ladder.id, 'chef');
  const reason = first.reasons.find((r) => r.type === 'text');
  assert.ok(reason.words.includes('поваром'));
});

test('«не нравится» опускает лестницу ниже', () => {
  const base = { interests: ['it', 'numbers'], value: 'money', study: 'any' };
  const plain = matchLadders(base, ladders).map((r) => r.ladder.id);
  const disliked = matchLadders({ ...base, text: read('бухгалтером быть не хочу') }, ladders).map((r) => r.ladder.id);
  assert.ok(plain.includes('finance'));
  assert.ok(!disliked.includes('finance'));
});

test('результат разбора всегда одинаковый', () => {
  const phrase = 'Собираю роботов, играю в Minecraft, нравится химия, но не люблю математику';
  assert.deepEqual(read(phrase), read(phrase));
});

// Финал: жюри вводит свои фразы. Сферы без отдельной лестницы (спорт, право, полиция,
// транспорт, журналистика, стройка) понимаем и честно помечаем как gap.
test('сферы без своей лестницы: понимаем и помечаем gap', () => {
  const cases = [
    ['люблю футбол и спорт', 'sport', 'people'],
    ['Маған футбол ұнайды', 'sport', 'people'],
    ['хочу стать юристом или адвокатом', 'law', 'people'],
    ['хочу работать в полиции', 'security', 'people'],
    ['хочу быть пилотом самолёта', 'transport', 'tech'],
    ['хочу быть журналистом', 'media', 'creative'],
    ['хочу строить, люблю стройку', 'build', 'tech'],
  ];
  for (const [phrase, gap, tag] of cases) {
    const r = read(phrase);
    assert.ok(r.gaps[gap]?.length > 0, `${phrase}: нет gap ${gap}`);
    assert.ok(r.tags[tag] > 0, `${phrase}: нет сферы ${tag}`);
    assert.equal(hasPositive(r), true, phrase);
  }
});

test('«не люблю спорт» — не gap и сфера в минус', () => {
  const r = read('не люблю спорт');
  assert.deepEqual(r.gaps, {});
  assert.equal(r.tags.people, -1);
});

test('«не знаю, кем быть» — нормальный ответ (unsure), а «не знаю» не отрицает интерес', () => {
  assert.equal(read('хочу много зарабатывать, не знаю кем быть').unsure, true);
  assert.equal(read('Я не знаю чем заниматься, мне ничего не интересно').unsure, true);
  assert.equal(read('әлі білмеймін').unsure, true);
  assert.equal(read('люблю роботов').unsure, false);
  const r = read('не знаю кем быть, но люблю рисовать');
  assert.equal(r.unsure, true);
  assert.ok(r.tags.creative > 0);
});

test('фразы жюри: каждая понята или помечена как «не знаю»', () => {
  const phrases = [
    'Я учусь в 9 классе, люблю футбол и спорт', 'Хочу стать юристом или адвокатом', 'Люблю животных, хочу быть ветеринаром',
    'Мне нравится рисовать и дизайн', 'Хочу стать врачом, хирургом', 'Люблю играть в компьютерные игры',
    'Мне нравится химия и биология', 'Хочу много зарабатывать, не знаю кем быть', 'Хочу стать блогером в тикток',
    'Хочу быть пилотом самолёта', 'люблю музыку и петь', 'Хочу работать в полиции', 'Хочу стать архитектором, строить дома',
    'Маған футбол ұнайды', 'Мен дәрігер болғым келеді', 'Мен бағдарламалауды жақсы көремін', 'хочу свой бизнес',
    'Люблю готовить', 'хочу стать учителем английского', 'психолог', 'Хочу работать на нефтянке вахтой',
    'Я не знаю чем заниматься, мне ничего не интересно', 'хочу стать стоматологом', 'люблю физику и электричество',
    'хочу быть журналистом', 'хочу работать в банке', 'люблю ухаживать за людьми', 'хочу стать машинистом поезда',
    'хочу строить, люблю стройку',
  ];
  for (const p of phrases) {
    const r = read(p);
    assert.ok(hasPositive(r) || r.unsure, p);
  }
  // новые слова 17.12: языки, игры, железная дорога, сельское хозяйство, туризм, «не знаю»
  assert.ok(read('люблю английский язык').ladders.teacher > 0);
  assert.ok(read('ағылшын тілін жақсы көремін').ladders.teacher > 0);
  assert.ok(read('люблю играть в доту').tags.it > 0);
  assert.ok(read('хочу работать на железной дороге').gaps.transport);
  assert.ok(read('хочу стать фермером').gaps.agro);
  assert.ok(read('у бабушки огород').gaps.agro);
  assert.ok(read('люблю путешествовать').gaps.tourism);
  assert.equal(read('не знаю').unsure, true);
  assert.equal(read('не знаю, но люблю машины').tags.tech, 1);
  assert.deepEqual(read('играю на гитаре').tags.it, undefined);
});
