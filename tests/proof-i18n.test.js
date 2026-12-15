// Финал: страница «Откуда данные», переводы и сценарий режима для жюри.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { analyzeText } from '../logic/text.js';
import { matchLadders } from '../logic/match.js';

const json = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url)));
const proof = await json('../data/proof.json');
const ru = await json('../i18n/ru.json');
const kk = await json('../i18n/kk.json');
const dict = await json('../data/interests.json');
const { ladders } = await json('../data/ladders.json');

const both = (x, where) => assert.ok(x?.ru && x?.kk, `${where}: нужен текст ru и kk`);

test('«Откуда данные»: каждый пункт на двух языках', () => {
  proof.principles.forEach((x, i) => both(x, `principles[${i}]`));
  proof.survey.items.forEach((x, i) => { assert.match(x.num, /^\d+ \/ \d+$/); both(x.text, `survey[${i}]`); });
  proof.interviews.forEach((x, i) => { both(x.who, `interview ${i + 1}`); both(x.how, `interview ${i + 1}`); both(x.used, `interview ${i + 1}`); });
  proof.events.forEach((x, i) => { assert.ok(x.date); both(x.what, `event ${i}`); both(x.changed, `event ${i}`); });
  proof.notYet.forEach((x, i) => both(x, `notYet[${i}]`));
  assert.match(proof.journal, /^https:\/\//);
});

test('«Откуда данные»: цифры опроса совпадают с N и ссылки на лестницы настоящие', () => {
  for (const x of proof.survey.items) assert.equal(Number(x.num.split(' / ')[1]), proof.survey.n);
  const ids = new Set(ladders.map((l) => l.id));
  for (const x of proof.interviews.filter((i) => i.ladder)) assert.ok(ids.has(x.ladder), x.ladder);
});

test('у каждой строки интерфейса есть перевод на казахский', () => {
  const missing = Object.keys(ru).filter((k) => !(k in kk));
  assert.deepEqual(missing, []);
  for (const gap of new Set(dict.keywords.map((e) => e.gap).filter(Boolean))) assert.ok(ru[`gap.${gap}`] && kk[`gap.${gap}`], gap);
});

test('режим для жюри: демо-ответы ведут на «Металлургию», где есть история из интервью', () => {
  for (const about of ['собираю роботов, люблю физику, но химию не люблю', 'робот құрастырамын, физика ұнайды, бірақ химия ұнамайды']) {
    const text = analyzeText(about, dict);
    const [first] = matchLadders({ grade: 9, interests: ['tech'], value: 'money', study: 'any', text }, ladders);
    assert.equal(first.ladder.id, 'metallurgy', about);
  }
  assert.ok(ladders.find((l) => l.id === 'metallurgy').steps.some((s) => s.story));
});
