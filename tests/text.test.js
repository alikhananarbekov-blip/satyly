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
  for (const phrase of ['хочу работать', 'готовлюсь к экзаменам', 'было бы здорово', 'люблю проводить время с друзьями', 'собираюсь поступать', 'учиться в колледже']) {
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
  assert.equal(hasPositive(read('люблю футбол')), false);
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
