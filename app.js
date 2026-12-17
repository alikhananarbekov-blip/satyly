import { INTERESTS, VALUES, STUDY, matchLadders } from './logic/match.js';
import { compareLadder, average, costsFromCities, takeHome, monthlyLeft } from './logic/compare.js';
import { TASKS, RESULTS, susScore, susLevel, summarizeTests, testsToTSV } from './logic/sus.js';
import { computeStats } from './logic/stats.js';
import { encodeProgress, decodeProgress, mergeProgress } from './logic/transfer.js';
import { pickStepZero, ageFromGrade } from './logic/step0.js';
import { generateCode, normalizeCode, isValidCode, findAnswer } from './logic/code.js';
import { analyzeText, hasPositive } from './logic/text.js';
import { answersFromCSV, meetingsFromCSV, mergeMeetings } from './logic/sheet.js';
import { enqueue, flush } from './logic/outbox.js';
import { CONFIG } from './config.js';

// ---------- Состояние ----------
// Всё, что знаем о пользователе, хранится только на его телефоне (localStorage).
const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(`satyly.${key}`)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(`satyly.${key}`, JSON.stringify(value)); } catch { /* приватный режим */ }
  },
};

const state = {
  lang: store.get('lang', 'ru'),
  answers: store.get('answers', null),
  withFamily: store.get('withFamily', false),
  myCodes: store.get('myCodes', []), // [{ code, ladderId, date, status: 'sent' | 'queued' | 'demo' }]
  joined: store.get('joined', []),
  plan: store.get('plan', null), // { ladderId, step0: bool } — лестница, которую школьник проверяет на деле
  shared: store.get('shared', []), // id лестниц, которые показали родителям
  pulse: store.get('pulse', {}), // { before: 1–5, after: 1–5 } — «насколько ясно» до и после
  tracked: store.get('tracked', {}), // какая анонимная статистика уже отправлена (чтобы не считать дважды)
  outbox: store.get('outbox', []), // что ждёт интернета (logic/outbox.js)
  sheet: store.get('sheet', null), // ответы и встречи из Google-таблицы, сохранённые для офлайна
  // Для команды (#/team): результаты тестов удобства, незаконченный тест, «телефон команды — не считать»
  tests: store.get('tests', []),
  testDraft: store.get('testDraft', null),
  noTrack: store.get('noTrack', false),
  stats: null, // разбор CSV формы — только в памяти, никуда не сохраняется
  expertDone: null, // 'sent' | 'queued' | 'demo' — анкета специалиста отправлена
  local: null, // ответы и встречи из файлов сайта
  data: null,
  i18n: {},
  flash: null, // сообщение после действия, показываем один раз
  entering: false, // экран открыт заново (а не перерисован на месте) — играем анимацию появления
  lastLadder: null, // прошлые итоги лестницы: от них анимируем счётчики при переключении «живу с семьёй»
  about: null, // разбор текста «о себе», который сейчас в анкете (logic/text.js)
  scrollTarget: null, // id блока, к которому прокрутить после перехода (из «Моего плана» — к вопросу)
  heroLadder: null, // профессия в сравнении «Актобе или Астана?»
  lastHero: null, // прошлые итоги этого сравнения: от них анимируем полоски и суммы
  askLadder: null, // сфера на экране «Вопрос специалисту»
  tour: null, // режим для жюри (#/jury): { i — номер шага, playing — листается сам, timer }
};

const app = document.getElementById('app');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
// Недорогой телефон (до 2 ГБ памяти) или режим экономии трафика — без анимаций появления:
// экран показывается сразу целиком, ничего не «доезжает»
const lite = Boolean(navigator.connection?.saveData) || (navigator.deviceMemory > 0 && navigator.deviceMemory <= 2);
if (lite) document.documentElement.classList.add('lite');
const calm = () => reduceMotion.matches || lite;


// Иконки сфер и лестниц: один рисованный набор в линию 24×24, цвет берут от текста (вместо эмодзи)
const ICON_PATHS = {
  tech: '<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2.5"/><path d="M12 5.5V3M12 18.5V21M5.5 12H3M18.5 12H21M16.6 7.4l1.8-1.8M7.4 16.6l-1.8 1.8M7.4 7.4 5.6 5.6M16.6 16.6l1.8 1.8"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M16.5 14.1c2.6.4 4.5 2.7 4.5 5.4"/>',
  medicine: '<path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5z"/>',
  numbers: '<path d="M4 20h16M7 16v-4M12 16V7M17 16V9"/>',
  it: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M9 20h6M12 16v4M10 8l-2 2 2 2M14 8l2 2-2 2"/>',
  creative: '<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>',
  business: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18"/>',
  money: '<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>',
  stability: '<path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
  interest: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  college: '<path d="M15 4a5 5 0 0 0-4.6 6.9L4 17.3V20h2.7l6.4-6.4A5 5 0 0 0 20 9l-3 3-3-1-1-3z"/>',
  university: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5M22 9v5"/>',
  any: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.5M12 17h.01"/>',
  factory: '<path d="M2 20h20M4 20v-9l5 3v-3l5 3V4h4v16"/>',
  derrick: '<path d="M8 21l4-18 4 18M9.3 15h5.4M10.4 10h3.2M6 21h12"/>',
  bolt: '<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>',
  receipt: '<path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  book: '<path d="M12 6c-2-1.5-5-2-9-2v14c4 0 7 .5 9 2 2-1.5 5-2 9-2V4c-4 0-7 .5-9 2zM12 6v14"/>',
  hat: '<path d="M7 14a4 4 0 1 1 1.5-7.7 4 4 0 0 1 7 0A4 4 0 1 1 17 14v6H7zM7 17h10"/>',
  megaphone: '<path d="M3 10h3v4H3zM6 10l9-5v14l-9-5M18 9a4 4 0 0 1 0 6M7 14l1.5 5H11l-1-4"/>',
  // разделы на главной
  stairs: '<path d="M3 20h4.5v-4.5H12V11h4.5V6.5H21"/>',
  scale: '<path d="M12 4v16M8 20h8M4.5 7h15M4.5 7 2 13M4.5 7 7 13M2 13h5a2.5 2.5 0 0 1-5 0M19.5 7 17 13M19.5 7 22 13M17 13h5a2.5 2.5 0 0 1-5 0"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  sprout: '<path d="M12 21v-8M12 13c0-4.5-3-7-8-7 0 4.5 3 7 8 7zM12 11c0-3.5 2.5-6 7-6 0 3.5-2.5 6-7 6z"/>',
  ask: '<path d="M5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4 4v-4h-.5A1.5 1.5 0 0 1 4 14.5v-9A1.5 1.5 0 0 1 5.5 4z"/><path d="M10 8.5a2 2 0 1 1 2.6 1.9c-.4.15-.6.5-.6.9v.2M12 13.6h.01"/>',
  code: '<path d="M5 9h15M4 15h15M10 4 8 20M16 4l-2 16"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.5"/>',
};
const LADDER_ICON = { metallurgy: 'factory', oil: 'derrick', 'it-1c': 'it', nurse: 'medicine', electric: 'bolt', finance: 'receipt', teacher: 'book', chef: 'hat', marketing: 'megaphone' };
const icon = (name) => (ICON_PATHS[name] ? `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON_PATHS[name]}</svg>` : '');
const ladderIcon = (id) => `<span class="cat-ico" aria-hidden="true">${icon(LADDER_ICON[id] || 'factory')}</span>`;

// ---------- Помощники ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function t(key, vars = {}) {
  const dict = state.i18n[state.lang] || {};
  let text = dict[key] ?? state.i18n.ru?.[key] ?? key;
  for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, v);
  return text;
}

const tr = (obj) => (obj ? obj[state.lang] ?? obj.ru : '');

// NBSP — неразрывный пробел: «тыс. ₸» не отрывается от числа при переносе строки
const NBSP = ' ';

function money(n) {
  const sign = n < 0 ? '−' : '';
  return `${sign}${Math.abs(Math.round(n)).toLocaleString('ru-RU')}${NBSP}₸`;
}

function thousands(n) {
  const unit = state.lang === 'kk' ? 'мың' : 'тыс.';
  return `${Math.round(n / 1000).toLocaleString('ru-RU')}${NBSP}${unit}`;
}

function range([min, max]) {
  const unit = state.lang === 'kk' ? 'мың' : 'тыс.';
  return `${Math.round(min / 1000)}–${Math.round(max / 1000)}${NBSP}${unit}${NBSP}₸`;
}

function bigMoney(n) {
  const abs = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(1).replace('.', ',')}${NBSP}млн${NBSP}₸`;
  }
  return `${sign}${thousands(abs)}${NBSP}₸`;
}

// Казахские месяцы пишем сами: во многих браузерах нет данных kk-KZ, и дата выходит как «2025 M05 14»
const KK_MONTHS = ['қаңтар', 'ақпан', 'наурыз', 'сәуір', 'мамыр', 'маусым', 'шілде', 'тамыз', 'қыркүйек', 'қазан', 'қараша', 'желтоқсан'];

function dateText(iso, { year = false, time = false, short = false } = {}) {
  const d = new Date(iso);
  if (state.lang !== 'kk') {
    return d.toLocaleString('ru-RU', {
      day: 'numeric', month: short ? 'short' : 'long',
      ...(year ? { year: 'numeric' } : {}),
      ...(time ? { hour: '2-digit', minute: '2-digit' } : {}),
    });
  }
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${year ? `${d.getFullYear()} жылғы ` : ''}${d.getDate()} ${KK_MONTHS[d.getMonth()]}${time ? `, ${hhmm}` : ''}`;
}

const formatDate = (iso) => dateText(iso, { time: true });

const ladderById = (id) => state.data.ladders.find((l) => l.id === id);


function rangeText(ladder) {
  const first = ladder.steps[0];
  const last = ladder.steps[ladder.steps.length - 1];
  return t('results.range', { from: `${thousands(first.salaryAktobe[0])}${NBSP}₸`, years: last.yearsFrom, to: `${thousands(last.salaryAktobe[1])}${NBSP}₸` });
}

// ---------- Загрузка ----------
async function loadJSON(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

async function load() {
  const [ru, kk, ladders, cities, step0, meetings, answers, dict, facts, proof] = await Promise.all([
    loadJSON('i18n/ru.json'),
    loadJSON('i18n/kk.json'),
    loadJSON('data/ladders.json'),
    loadJSON('data/cities.json'),
    loadJSON('data/step0.json'),
    loadJSON('data/meetings.json'),
    loadJSON('data/answers.json'),
    loadJSON('data/interests.json'),
    loadJSON('data/facts.json'),
    loadJSON('data/proof.json'),
  ]);
  state.i18n = { ru, kk };
  state.local = { answers, meetings: meetings.meetings };
  state.data = {
    ladders: ladders.ladders,
    cities,
    costs: costsFromCities(cities), // аренда (Krisha.kz) и прожиточный минимум (БНС) — для сравнения на лестницах
    opportunities: step0.opportunities,
    meetings: meetings.meetings,
    answers,
    dict,
    facts: facts.facts,
    proof,
  };
  applySheet();
}

// Ответы и встречи = файлы сайта + Google-таблица (таблица главнее)
function applySheet() {
  const sheet = state.sheet || {};
  state.data.answers = { ...state.local.answers, ...(sheet.answers || {}) };
  state.data.meetings = mergeMeetings(state.local.meetings, sheet.meetings || []);
}

async function fetchText(url, ms = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    if (!res.ok) throw new Error(`${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

// Подтягиваем свежие ответы и встречи из Google-таблицы (если она подключена в config.js).
// Не чаще раза в минуту, кроме явной проверки кода (force).
let sheetJob = null;
let sheetAt = 0;
function refreshSheets({ force = false } = {}) {
  const { answersCsv, meetingsCsv } = CONFIG.sheets || {};
  if ((!answersCsv && !meetingsCsv) || !navigator.onLine) return Promise.resolve(false);
  if (sheetJob) return sheetJob;
  if (!force && Date.now() - sheetAt < 60e3) return Promise.resolve(false);
  sheetJob = (async () => {
    const [a, m] = await Promise.allSettled([
      answersCsv ? fetchText(answersCsv) : Promise.reject(),
      meetingsCsv ? fetchText(meetingsCsv) : Promise.reject(),
    ]);
    if (a.status !== 'fulfilled' && m.status !== 'fulfilled') return false;
    const sheet = { ...(state.sheet || {}) };
    if (a.status === 'fulfilled') sheet.answers = answersFromCSV(a.value);
    if (m.status === 'fulfilled') sheet.meetings = meetingsFromCSV(m.value, state.data.ladders.map((l) => l.id));
    sheetAt = Date.now();
    state.sheet = sheet;
    store.set('sheet', sheet);
    applySheet();
    return true;
  })().catch(() => false).finally(() => { sheetJob = null; });
  return sheetJob;
}

// После обновления таблицы перерисовываем только то, что не сотрёт набранный текст
function refreshLive() {
  const { page, param } = currentRoute();
  if (page === 'ladder') {
    const box = document.getElementById('meetings');
    const ladder = ladderById(param);
    if (box && ladder) box.innerHTML = viewMeetings(ladder);
  } else if (page === 'ask') {
    const box = document.getElementById('meetings');
    const ladder = ladderById(state.askLadder ?? state.plan?.ladderId);
    if (box && ladder) box.innerHTML = viewMeetings(ladder);
  } else if (page === 'code') {
    const box = document.getElementById('mine');
    if (box) box.innerHTML = viewMine();
  } else if (page === 'plan' || page === '') {
    render({ keepScroll: true });
  }
}

// ---------- Экраны ----------
// Живое сравнение «Актобе или Астана?» по профессии: больше всего понравилось школьникам на тестах.
// Те же расчёты, что на экране лестницы (logic/compare.js), по настоящим данным.
function viewDuel() {
  const ladders = state.data.ladders.filter((l) => !l.test);
  const ladder = ladderById(state.heroLadder) || ladders[0];
  const cmp = compareLadder(ladder, state.data.costs, { aktobeWithFamily: state.withFamily });
  const max = Math.max(cmp.totals.aktobe, cmp.totals.astana, 1);
  const ratio = (v, m) => +(Math.max(0, v) / m).toFixed(3);
  const prev = state.lastHero || null;
  state.lastHero = { id: ladder.id, ...cmp.totals, max };
  const row = (city) => `
      <div class="duel-row ${city}">
        <span class="duel-city">${esc(t(`ladder.${city}`))}</span>
        <b class="duel-sum" data-count="${cmp.totals[city]}" data-from="${prev ? prev[city] : cmp.totals[city]}">${esc(bigMoney(cmp.totals[city]))}</b>
        <span class="duel-bar" aria-hidden="true"><i data-scale="${ratio(cmp.totals[city], max)}" data-from="${prev ? ratio(prev[city], prev.max) : ratio(cmp.totals[city], max)}" style="transform:scaleX(${ratio(cmp.totals[city], max)})"></i></span>
      </div>`;
  return `
    <section class="hero duel-card">
      <h2>${esc(t('duel.title'))}</h2>
      <label class="hero-pick"><span>${esc(t('duel.pick'))}</span>
        <select data-action="hero-ladder">${ladders.map((l) => `<option value="${esc(l.id)}" ${l.id === ladder.id ? 'selected' : ''}>${esc(shortTitle(l))}</option>`).join('')}</select>
      </label>
      <div class="duel" aria-live="polite">${row('aktobe')}${row('astana')}</div>
      <p class="duel-verdict">${esc(t(`compare.better.${cmp.better}`, { years: cmp.years, diff: bigMoney(cmp.difference) }))}</p>
      <label class="switch"><input type="checkbox" role="switch" data-action="family" ${state.withFamily ? 'checked' : ''}><span>${esc(t('compare.family'))}</span></label>
      <p class="hero-text">${esc(t('duel.how'))} <a href="#/ladder/${esc(ladder.id)}">${esc(t('duel.more'))}</a></p>
    </section>`;
}

// Главная — «переходник»: крупные плитки к разделам и почти без текста
// (отзыв школьника 13.12: «сайт перегружен, много надписей, сделайте главную переходником к функциям»)
function viewHome() {
  const main = state.answers
    ? { href: '#/results', ico: 'stairs', title: t('hub.results'), sub: t('hub.resultsSub') }
    : { href: '#/quiz', ico: 'stairs', title: t('hub.quiz'), sub: t('hub.quizSub') };
  const tiles = [
    { href: '#/cities', ico: 'scale', title: t('hub.compare'), sub: t('hub.compareSub') },
    { href: '#/ladders', ico: 'grid', title: t('home.all'), sub: t('hub.allSub', { n: state.data.ladders.length }) },
    { href: '#/step0', ico: 'sprout', title: t('hub.step0'), sub: t('hub.step0Sub') },
    { href: '#/ask', ico: 'ask', title: t('hub.ask'), sub: t('hub.askSub') },
  ];
  const tile = (x, cls = '') => `
      <a class="tile${cls}" href="${x.href}">
        <span class="tile-ico" aria-hidden="true">${icon(x.ico)}</span>
        <span class="tile-text"><b>${esc(x.title)}</b><small>${esc(x.sub)}</small></span>
      </a>`;
  const { proof } = state.data;
  return `
    <h1 class="hub-title">${esc(t('home.title'))}</h1>
    <p class="trust">${esc(t('home.trust'))}</p>
    <nav class="hub" aria-label="${esc(t('hub.nav'))}">
      ${tile(main, ' tile-main')}
      ${tiles.map((x) => tile(x)).join('')}
    </nav>
    ${viewPlanMini()}
    ${state.myCodes.length ? codeLink() : ''}
    <a class="card catalog-item proof-link" href="#/proof">
      <span class="cat-ico" aria-hidden="true">${icon('check')}</span>
      <span class="cat-body"><b>${esc(t('home.proof'))}</b><span class="cat-meta">${esc(t('home.proofSub', { sources: sourceCount(), interviews: proof.interviews.length, n: proof.survey.n }))}</span></span>
      <span class="arr" aria-hidden="true">→</span>
    </a>
    <a class="jury-link" href="#/jury">${esc(t('home.jury'))}</a>`;
}

// Сколько источников зарплат у настоящих (не тестовых) лестниц
const sourceCount = () => state.data.ladders.filter((l) => !l.test).reduce((n, l) => n + l.sources.length, 0);

// Строка «У меня есть код ответа» — на главной (если уже спрашивал) и на экране вопроса
const codeLink = () => `
    <a class="card catalog-item code-link" href="#/code">
      <span class="cat-ico" aria-hidden="true">${icon('code')}</span>
      <span class="cat-body"><b>${esc(t('home.checkCode'))}</b></span>
      <span class="arr" aria-hidden="true">→</span>
    </a>`;

// Проверенная цифра про Актобе: источник и дата видны сразу, ссылка ведёт на первоисточник
function viewFact() {
  const fact = state.data.facts?.[0];
  if (!fact) return '';
  const date = dateText(`${fact.date}T12:00:00+05:00`, { year: true });
  return `
    <a class="fact" href="${esc(fact.url)}" target="_blank" rel="noopener">
      <span class="fact-num">${esc(fact.num)}</span>
      <span class="fact-text">${esc(tr(fact.text))}</span>
      <span class="fact-src">${esc(tr(fact.source))}, ${esc(date)}</span>
    </a>`;
}

function chip(type, name, value, label, checked) {
  return `<label class="chip"><input type="${type}" name="${name}" value="${esc(value)}" ${checked ? 'checked' : ''}><span>${icon(value)}${esc(label)}</span></label>`;
}

function question(n, title, chipsHtml, { hint = '', cls = '', extra = '' } = {}) {
  return `
    <div class="card q" style="--q:${n}">
      <fieldset>
        <legend><span class="qhead"><span class="qnum" data-n="${n}" aria-hidden="true"></span>${esc(title)}</span></legend>
        ${hint ? `<p class="hint">${esc(hint)}</p>` : ''}
        <div class="chips ${cls}">${chipsHtml}</div>
      </fieldset>
      ${extra}
    </div>`;
}

// ---------- Текст «о себе» ----------
const shortTitle = (ladder) => tr(ladder.title).split(':')[0];
let shownFound = new Set(); // что уже показано в «Поняли так» — новые пункты появляются с анимацией

// Разбираем текст и рисуем, что поняли: сферы и профессии «за», потом «не нравится»
function viewFound(text, { animateNew = false } = {}) {
  state.about = analyzeText(text, state.data.dict);
  const r = state.about;
  const ladderItems = Object.entries(r.ladders).map(([id, v]) => ({ key: `ladder:${id}`, v, ico: LADDER_ICON[id], label: shortTitle(ladderById(id)), cls: 'ladder' }));
  // сфера «IT» и лестница «IT» с тем же знаком — одна плашка, а не две одинаковые
  const sameAsLadder = (label, v) => ladderItems.some((l) => l.label === label && (l.v > 0) === (v > 0));
  const items = [
    ...ladderItems,
    ...Object.entries(r.tags).map(([id, v]) => ({ key: `tag:${id}`, v, ico: id, label: t(`interest.${id}`), cls: '' }))
      .filter((i) => !sameAsLadder(i.label, i.v)),
  ].sort((a, b) => (b.v > 0) - (a.v > 0));

  const keys = new Set(items.map((i) => i.key));
  const fresh = (key) => animateNew && !shownFound.has(key);
  shownFound = keys;

  if (!text.trim()) return '';
  // Сфера без своей лестницы (спорт, право…) — честно говорим и подбираем ближайшие по сферам
  const gaps = Object.keys(r.gaps).map((g) => `<p class="found-gap">${esc(t('quiz.gap', { name: t(`gap.${g}`) }))}</p>`).join('');
  const list = items.map((i) => {
    const note = i.v < 0 ? t('quiz.dislike') : r.words[i.key].map((w) => `«${w}»`).join(', ');
    return `<span class="found-item ${i.cls}${i.v < 0 ? ' neg' : ''}${fresh(i.key) ? ' new' : ''}">${icon(i.ico)}${esc(i.label)}<small>${esc(note)}</small></span>`;
  }).join('');
  return `
    ${items.length ? `<p class="found-title">${esc(t('quiz.understood'))}</p><div class="found-list">${list}</div>` : ''}
    ${gaps}
    ${r.unsure && !hasPositive(r) ? `<p class="found-gap">${esc(t('quiz.unsure'))}</p>` : ''}
    ${hasPositive(r) || r.unsure ? '' : `<p class="found-none">${esc(t('quiz.aboutNone'))}</p>`}`;
}

function viewAbout(text) {
  return `
    <div class="about">
      <label class="about-label" for="about">${esc(t('quiz.about'))}</label>
      <textarea id="about" name="about" maxlength="300" rows="2" placeholder="${esc(t('quiz.aboutPlaceholder'))}">${esc(text)}</textarea>
      <div class="found" id="found" aria-live="polite">${viewFound(text)}</div>
      <p class="about-note">${esc(t('quiz.aboutPrivacy'))}</p>
    </div>`;
}

let aboutTimer = 0;
function updateAbout() {
  const field = document.getElementById('about');
  const box = document.getElementById('found');
  if (!field || !box) return;
  box.innerHTML = viewFound(field.value, { animateNew: true });
  updateQuizProgress();
}

// draft — что сейчас выбрано в анкете (чтобы при ошибке ничего не потерялось)
function viewQuiz(error = '', draft = state.answers) {
  const a = draft || {};
  const interests = new Set(a.interests || []);
  return `
    <div class="title-row"><h1>${esc(t('quiz.title'))}</h1><span class="counter" id="quiz-count" aria-hidden="true">0 / 4</span></div>
    <form id="quiz" class="stagger-host" novalidate>
      ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
      ${question(1, t('quiz.grade'), [7, 8, 9, 10, 11].map((g) => chip('radio', 'grade', g, String(g), Number(a.grade) === g)).join(''), { cls: 'grades' })}
      ${question(2, t('quiz.interests'), INTERESTS.map((i) => chip('checkbox', 'interests', i, t(`interest.${i}`), interests.has(i))).join(''), { hint: t('quiz.interestsHint'), extra: viewAbout(a.about || '') })}
      ${question(3, t('quiz.value'), VALUES.map((v) => chip('radio', 'value', v, t(`value.${v}`), a.value === v)).join(''))}
      ${question(4, t('quiz.study'), STUDY.map((s) => chip('radio', 'study', s, t(`study.${s}`), (a.study || 'any') === s)).join(''))}
      ${state.pulse.before ? '' : viewPulse('before')}
      <button class="btn block quiz-submit" type="submit">${esc(t('quiz.submit'))}<span class="arr" aria-hidden="true">→</span></button>
    </form>`;
}

// Анонимный вопрос «насколько ясно» по шкале 1–5: до подбора (в анкете) и после (на лестнице).
// Это ориентир для метрики, а не доказательство, что сайт кого-то «удержал».
function viewPulse(when) {
  const scale = [1, 2, 3, 4, 5].map((n) => (when === 'before'
    ? chip('radio', 'pulse', n, String(n), false)
    : `<button type="button" class="chip" data-action="pulse-after" data-v="${n}"><span>${n}</span></button>`)).join('');
  const body = `
    <div class="chips scale">${scale}</div>
    <div class="scale-ends" aria-hidden="true"><span>${esc(t('pulse.low'))}</span><span>${esc(t('pulse.high'))}</span></div>`;
  if (when === 'before') {
    return `
      <div class="card pulse">
        <fieldset>
          <legend><span class="opt">${esc(t('pulse.optional'))}</span>${esc(t('pulse.before'))}</legend>
          ${body}
        </fieldset>
      </div>`;
  }
  return `
    <section class="card pulse reveal" id="pulse-after">
      <h2>${esc(t('pulse.afterTitle'))}</h2>
      <p class="pulse-q" id="pulse-q">${esc(t('pulse.after'))}</p>
      <div role="group" aria-labelledby="pulse-q">${body}</div>
    </section>`;
}

function reasonText(r) {
  if (r.type === 'interest') return t('reason.interest', { tags: r.tags.map((x) => t(`interest.${x}`)).join(', ') });
  if (r.type === 'value') return t('reason.value', { value: t(`value.${r.value}`) });
  if (r.type === 'study') return t('reason.study', { value: t(`study.${r.value}`) });
  if (r.type === 'text') return t('reason.text', { words: r.words.map((w) => `«${w}»`).join(', ') });
  return '';
}

// Ступени-столбики: высота — средняя зарплата ступени в Актобе, последняя (вершина) — оранжевая
function stepBars(ladder) {
  const avgs = ladder.steps.map((s) => average(s.salaryAktobe));
  const max = Math.max(...avgs);
  const last = avgs.length - 1;
  return `<span class="rbars" aria-hidden="true">${avgs.map((v, i) =>
    `<i style="height:${Math.max(18, Math.round((v / max) * 100))}%;--o:${i === last ? 1 : (0.3 + (0.45 * i) / Math.max(1, last - 1)).toFixed(2)};--i:${i}"${i === last ? ' class="peak"' : ''}></i>`).join('')}</span>`;
}

// Откуда зарплаты: метод и ссылки на вакансии и статистику — у каждой настоящей лестницы
function viewSources(ladder) {
  if (!ladder.sources?.length) return '';
  const txt = (v) => (typeof v === 'string' ? v : tr(v));
  const estimate = ladder.steps.some((s) => s.estimate) ? `<p>${esc(t('ladder.estimateNote'))}</p>` : '';
  const items = ladder.sources.map((s) => `
    <li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(txt(s.title))}</a>${s.date ? `, ${esc(txt(s.date))}` : ''}</li>`).join('');
  return `
    <details class="src-note">
      <summary>${esc(t('ladder.srcSummary'))}</summary>
      ${estimate}
      ${ladder.salaryNote ? `<p>${esc(txt(ladder.salaryNote))}</p>` : ''}
      <ul>${items}</ul>
    </details>`;
}

// Возможность «Ступени 0»: видно название и возраст, описание и ссылка — по нажатию
function oppItem(o) {
  return `
        <li><details class="opp">
          <summary><span class="opp-title">${esc(tr(o.title))}</span>
            <span class="opp-meta">${esc(t('step0.age', { min: o.minAge, max: o.maxAge ?? 17 }))}${o.verify ? ` <span class="badge">${esc(t('step0.verify'))}</span>` : ''}</span></summary>
          <p>${esc(tr(o.text))}</p>
          ${o.url ? `<a class="more" href="${esc(o.url)}" target="_blank" rel="noopener">${esc(t('step0.link'))}</a>` : ''}
        </details></li>`;
}

// Название лестницы делим на сферу («IT») и путь («от стажёра до …»)
const ladderPath = (ladder) => tr(ladder.title).split(':').slice(1).join(':').trim();
const startMoney = (ladder) => `${thousands(ladder.steps[0].salaryAktobe[0])}${NBSP}₸`;
const topMoney = (ladder) => bigMoney(ladder.steps[ladder.steps.length - 1].salaryAktobe[1]);

function viewResults() {
  if (!state.answers) return viewQuiz();
  const text = state.answers.about ? analyzeText(state.answers.about, state.data.dict) : null;
  const matches = matchLadders({ ...state.answers, text }, state.data.ladders);
  const cards = matches.map(({ ladder, reasons }, i) => {
    const why = reasons.length ? reasons.map((r) => reasonText(r)).join(' · ') : t('reason.none');
    const years = ladder.steps[ladder.steps.length - 1].yearsFrom;
    return `
      <a class="card result${i === 0 ? ' first' : ''}" href="#/ladder/${esc(ladder.id)}" style="--i:${i}">
        <span class="result-head">
          ${ladderIcon(ladder.id)}
          <span class="result-title"><b>${esc(shortTitle(ladder))}</b><span>${esc(ladderPath(ladder))}</span></span>
          <span class="rank" aria-hidden="true">${i + 1}</span>
        </span>
        <span class="money"><b>${esc(startMoney(ladder))}</b><span class="m-arr" aria-hidden="true">→</span><b class="peak-sum">${esc(topMoney(ladder))}</b></span>
        ${stepBars(ladder)}
        <span class="why">✓ ${esc(why)}</span>
        <span class="result-foot"><span>${esc(t('results.meta', { years, n: ladder.steps.length }))}</span>${ladder.test ? `<span class="badge">${esc(t('test.badge'))}</span>` : ''}</span>
      </a>`;
  }).join('');
  return `
    <h1>${esc(t('results.title'))}</h1>
    <p class="lead small-lead">${esc(t('results.tap'))}</p>
    ${viewResultsNote(text)}
    <div class="results-grid">${cards}</div>
    <div class="stack results-more">
      <a class="btn block ghost" href="#/ladders">${esc(t('results.all', { n: state.data.ladders.length }))}</a>
      <a class="btn block ghost" href="#/quiz">${esc(t('results.restart'))}</a>
    </div>
    ${viewTransfer()}`;
}

// Над результатами: «отдельной лестницы пока нет» или «не знаю, кем быть — это нормально»
function viewResultsNote(text) {
  if (!text) return '';
  const [gap] = Object.entries(text.gaps);
  if (gap) {
    const [id, words] = gap;
    return `
    <div class="card gap-note" role="note">
      <p>${esc(t('results.gap', { words: words.map((w) => `«${w}»`).join(', '), name: t(`gap.${id}`) }))}</p>
      <a class="btn small ghost" href="#/ask">${esc(t('results.gapAsk'))}</a>
    </div>`;
  }
  if (text.unsure && !hasPositive(text)) {
    return `
    <div class="card gap-note" role="note">
      <p>${esc(t('results.unsure'))}</p>
      <a class="btn small ghost" href="#/step0">${esc(t('hub.step0'))}</a>
    </div>`;
  }
  return '';
}

// Каталог: все лестницы, а не только 3 подобранные
function viewAll() {
  const items = state.data.ladders.map((ladder, i) => {
    const mine = state.plan?.ladderId === ladder.id;
    return `
      <li style="--i:${i}">
        <a class="card catalog-item${mine ? ' mine' : ''}" href="#/ladder/${esc(ladder.id)}">
          ${ladderIcon(ladder.id)}
          <span class="cat-body">
            <b>${esc(tr(ladder.title))}</b>
            <span class="cat-meta">${esc(rangeText(ladder))}</span>
            <span class="cat-tags">${ladder.test ? `<span class="badge">${esc(t('test.badge'))}</span>` : ''}${mine ? `<span class="badge plan-badge">${esc(t('all.inPlan'))}</span>` : ''}</span>
          </span>
          <span class="arr" aria-hidden="true">→</span>
        </a>
      </li>`;
  }).join('');
  return `
    <button class="link-btn" data-action="back">${esc(t('ladder.back'))}</button>
    <h1>${esc(t('all.title'))}</h1>
    <p class="lead">${esc(t('all.text', { n: state.data.ladders.length }))}</p>
    <ul class="catalog stagger-host">${items}</ul>`;
}

// ---------- Мой план ----------
// Шесть шагов, чтобы проверить лестницу на деле. Большая часть отмечается сама —
// по тому, что школьник уже сделал на сайте (вопрос, ответ, встреча, показал родителям).
function planSteps(ladder) {
  const codes = state.myCodes.filter((c) => c.ladderId === ladder.id);
  const meetingIds = new Set(state.data.meetings.filter((m) => m.ladderId === ladder.id).map((m) => m.id));
  const hasMeetings = upcomingMeetings(ladder).length > 0;
  const opps = pickStepZero(state.data.opportunities, { grade: state.answers?.grade ?? 9, tags: ladder.interests });
  const toAction = `<button type="button" class="btn small" data-action="go-action" data-id="${esc(ladder.id)}">${esc(t('plan.go'))}</button>`;
  return [
    { key: 'pick', done: true, title: t('plan.pick'), body: esc(tr(ladder.title)) },
    {
      key: 'step0',
      done: Boolean(state.plan.step0),
      title: t('plan.step0'),
      body: `${opps.length ? `<ul class="plan-opps">${opps.map((o) => `<li>${o.url ? `<a href="${esc(o.url)}" target="_blank" rel="noopener">${esc(tr(o.title))}</a>` : esc(tr(o.title))}</li>`).join('')}</ul>` : ''}
        <label class="check"><input type="checkbox" data-action="plan-step0" ${state.plan.step0 ? 'checked' : ''}><span>${esc(t('plan.step0Done'))}</span></label>`,
    },
    { key: 'ask', done: codes.length > 0, title: t('plan.ask'), action: toAction },
    {
      key: 'answer',
      done: codes.some((c) => findAnswer(c.code, state.data.answers)),
      title: t('plan.answer'),
      body: codes.length ? codes.map((c) => `<code>${esc(c.code)}</code>`).join(' ') : '',
      action: codes.length ? `<a class="btn small" href="#/code">${esc(t('code.check'))}</a>` : '',
    },
    {
      key: 'meet',
      done: state.joined.some((id) => meetingIds.has(id)),
      title: t('plan.meet'),
      body: hasMeetings ? '' : esc(t('plan.noMeetings')),
      action: hasMeetings ? toAction : '',
    },
    {
      key: 'share',
      done: state.shared.includes(ladder.id),
      title: t('plan.share'),
      action: `<button type="button" class="btn small" data-action="share" data-id="${esc(ladder.id)}">${esc(t('ladder.share'))}</button>`,
    },
  ];
}

function viewPlan() {
  const ladder = state.plan && ladderById(state.plan.ladderId);
  if (!ladder) {
    return `
      <h1>${esc(t('plan.title'))}</h1>
      <p class="lead">${esc(t('plan.empty'))}</p>
      <a class="btn block" href="#/ladders">${esc(t('home.all'))}<span class="arr" aria-hidden="true">→</span></a>`;
  }
  const steps = planSteps(ladder);
  const done = steps.filter((s) => s.done).length;
  const items = steps.map((s, i) => `
    <li class="plan-step${s.done ? ' done' : ''}" style="--i:${i}">
      <span class="plan-dot" aria-hidden="true">${s.done ? '✓' : i + 1}</span>
      <div class="plan-main">
        <h3>${esc(s.title)}<span class="sr-only"> — ${esc(s.done ? t('plan.doneSr') : t('plan.todoSr'))}</span></h3>
        ${s.body ? `<div class="muted">${s.body}</div>` : ''}
        ${!s.done && s.action ? `<div class="plan-act">${s.action}</div>` : ''}
      </div>
    </li>`).join('');
  return `
    <h1>${esc(t('plan.title'))}</h1>
    <a class="card plan-head" href="#/ladder/${esc(ladder.id)}">
      ${ladderIcon(ladder.id)}
      <span class="cat-body"><b>${esc(tr(ladder.title))}</b>
        <span class="cat-meta">${esc(t('plan.progress', { done, total: steps.length }))}</span>
        <span class="meter" aria-hidden="true"><i style="transform:scaleX(${(done / steps.length).toFixed(3)})"></i></span>
      </span>
    </a>
    <p class="muted">${esc(t('plan.lead'))}</p>
    ${done === steps.length ? `<p class="ok pop" role="status">${esc(t('plan.allDone'))}</p>` : ''}
    <ol class="plan stagger-host">${items}</ol>
    <a class="btn block ghost" href="#/ladders">${esc(t('plan.change'))}</a>
    ${viewTransfer()}`;
}

// Карточка плана на главной — чтобы вернуться к шагам
function viewPlanMini() {
  const ladder = state.plan && ladderById(state.plan.ladderId);
  if (!ladder) return '';
  const steps = planSteps(ladder);
  const done = steps.filter((s) => s.done).length;
  return `
    <a class="card plan-head plan-mini" href="#/plan">
      ${ladderIcon(ladder.id)}
      <span class="cat-body"><b>${esc(t('home.planCard', { title: shortTitle(ladder) }))}</b>
        <span class="cat-meta">${esc(t('plan.progress', { done, total: steps.length }))}</span>
        <span class="meter" aria-hidden="true"><i style="transform:scaleX(${(done / steps.length).toFixed(3)})"></i></span>
      </span>
      <span class="arr" aria-hidden="true">→</span>
    </a>`;
}

function viewLadder(id) {
  const ladder = ladderById(id);
  if (!ladder) return viewResults();
  const cmp = compareLadder(ladder, state.data.costs, { aktobeWithFamily: state.withFamily });

  // Если экран перерисован на месте (переключатель, язык) — анимируем от прошлых чисел к новым
  const prev = !state.entering && state.lastLadder?.id === ladder.id ? state.lastLadder : null;
  const familyChanged = prev && prev.family !== state.withFamily;
  const totalMax = Math.max(cmp.totals.aktobe, cmp.totals.astana, 1);
  const ratio = (v, max) => +(Math.max(0, v) / max).toFixed(3);
  state.lastLadder = { id: ladder.id, family: state.withFamily, ...cmp.totals, max: totalMax };

  // одна шкала для всех полосок лестницы: видно и рост по ступеням, и разницу городов
  const maxSal = Math.max(...ladder.steps.flatMap((s) => [s.salaryAktobe[1], s.salaryAstana[1]]));
  const pct = (n) => `${((n / maxSal) * 100).toFixed(1)}%`;
  const bar = (cls, [min, max]) => `<span class="bar ${cls}" aria-hidden="true"><i style="width:${pct(max)}"></i><b style="width:${pct(min)}"></b></span>`;
  // плашка под зарплатой: «+120 000 ₸ остаётся» или «32 000 ₸ не хватает» — без загадочного минуса
  const left = (n, bump) => `<div class="left ${n < 0 ? 'neg' : 'pos'}${bump ? ' bump' : ''}"><strong>${n > 0 ? '+' : ''}${esc(money(Math.abs(n)))}</strong> <span>${esc(t(n < 0 ? 'ladder.short' : 'ladder.left'))}</span></div>`;
  const shortAktobe = cmp.steps.some((s) => s.aktobe.left < 0);
  const shortAstana = cmp.steps.some((s) => s.astana.left < 0);
  const shortKey = shortAktobe ? 'ladder.legendShort' : shortAstana ? 'ladder.legendShortAstana' : '';
  const hasEstimate = ladder.steps.some((s) => s.estimate);
  const legend = `
    <p class="legend">${esc(t('ladder.legend'))}${shortKey ? ` ${esc(t(shortKey))}` : ''}</p>`;

  // лестница рисуется сверху вниз: верхняя ступень первой; появляется снизу вверх (--i)
  const steps = ladder.steps.map((step, i) => {
    const c = cmp.steps[i];
    const peak = i === ladder.steps.length - 1;
    const year = step.yearsFrom === 0 ? t('ladder.yearStart') : t('ladder.year', { n: step.yearsFrom });
    const story = step.story ? `<p class="story">«${esc(tr(step.story.text))}» — ${esc(tr(step.story.who))}</p>` : '';
    return `
      <li class="step${peak ? ' peak' : ''}" style="--i:${i}">
        <span class="node" aria-hidden="true">${i + 1}</span>
        <div class="step-head"><h3>${esc(tr(step.title))}${step.estimate ? ` <span class="badge est">${esc(t('ladder.estimate'))}</span>` : ''}</h3><span class="step-year">${esc(year)}</span></div>
        <div class="cities">
          <div class="city"><b>${esc(t('ladder.aktobe'))}</b><span class="sal">${esc(range(step.salaryAktobe))}</span>
            ${bar('aktobe', step.salaryAktobe)}${left(c.aktobe.left, familyChanged)}</div>
          <div class="city astana"><b>${esc(t('ladder.astana'))}</b><span class="sal">${esc(range(step.salaryAstana))}</span>
            ${bar('astana', step.salaryAstana)}${left(c.astana.left, false)}</div>
        </div>
        ${story}
      </li>`;
  }).reverse().join('');
  const withStory = ladder.steps.filter((s) => s.story).length;
  const storyNote = withStory < ladder.steps.length
    ? `<p class="story-note">${esc(t(withStory ? 'ladder.storyPendingRest' : 'ladder.storyPendingAll'))}</p>` : '';
  // Быстрые переходы по длинной странице (на телефоне это 5+ экранов)
  const jump = [['lad-steps', 'jump.steps'], ['lad-compare', 'jump.compare'], ['lad-step0', 'jump.step0'], ['action', 'jump.ask']]
    .map(([id, key]) => `<button type="button" data-action="jump" data-target="${id}">${esc(t(key))}</button>`).join('');

  const verdict = t(`compare.better.${cmp.better}`, { years: cmp.years, diff: bigMoney(cmp.difference) });
  const total = (city, value) => `
    <div class="total ${city}">
      <b>${esc(t(`ladder.${city}`))} · ${esc(t('compare.total', { years: cmp.years }))}</b>
      <span class="sum${value < 0 ? ' neg' : ''}" data-count="${value}" data-from="${prev ? prev[city] : 0}">${esc(bigMoney(value))}</span>
      <span class="tbar" aria-hidden="true"><i data-scale="${ratio(value, totalMax)}" data-from="${prev ? ratio(prev[city], prev.max) : 0}" style="transform:scaleX(${ratio(value, totalMax)})"></i></span>
    </div>`;

  const opps = pickStepZero(state.data.opportunities, { grade: state.answers?.grade ?? 9, tags: ladder.interests });
  const oppsHtml = opps.length
    ? `<ul class="opps">${opps.map(oppItem).join('')}</ul>`
    : `<p class="muted">${esc(t('step0.empty'))}</p>`;

  return `
    <button class="link-btn" data-action="back">${esc(t('ladder.back'))}</button>
    <div class="ladder-title">
      ${ladderIcon(ladder.id)}
      <div><h1>${esc(shortTitle(ladder))}</h1><p class="ladder-sub">${esc(ladderPath(ladder))}</p></div>
    </div>
    ${ladder.test ? `<details class="test-note"><summary>${esc(t('ladder.testSummary'))}</summary><p>${esc(t('test.note'))}</p></details>` : viewSources(ladder)}
    <div class="lad-summary">
    <div class="stats">
      <div class="stat"><span>${esc(t('ladder.yearStart'))}</span><b>${esc(t('ladder.from', { sum: startMoney(ladder) }))}</b></div>
      <div class="stat"><span>${esc(t('ladder.statTop', { years: ladder.steps[ladder.steps.length - 1].yearsFrom }))}</span><b>${esc(t('ladder.upTo', { sum: topMoney(ladder) }))}</b></div>
    </div>
    <div class="ladder-actions">
      ${state.plan?.ladderId === ladder.id
        ? `<a class="btn ghost in-plan" href="#/plan">${esc(t('ladder.inPlan'))}</a>`
        : `<button type="button" class="btn ghost" data-action="set-plan" data-id="${esc(ladder.id)}">${esc(t('ladder.toPlan'))}</button>`}
      <button type="button" class="btn ghost" data-action="share" data-id="${esc(ladder.id)}">${esc(t('ladder.share'))}</button>
    </div>
    </div>
    <nav class="jump" aria-label="${esc(t('jump.label'))}">${jump}</nav>

    <div class="lad-cols">
    <div class="lad-main">
    <h2 id="lad-steps">${esc(t('ladder.steps'))}</h2>
    <label class="switch"><input type="checkbox" role="switch" data-action="family" ${state.withFamily ? 'checked' : ''}><span>${esc(t('compare.family'))}</span></label>
    ${legend}
    <ol class="ladder stagger-host">${steps}</ol>
    ${storyNote}
    ${expertCard(t('ladder.expertCta'), `#/expert/${ladder.id}`)}
    <section class="card reveal" id="lad-step0">
      <h2>${esc(t('step0.title'))}</h2>
      ${oppsHtml}
    </section>
    </div>

    <div class="lad-side">
    <section class="card reveal" id="lad-compare">
      <h2>${esc(t('compare.title', { years: cmp.years }))}</h2>
      <div class="totals">${total('aktobe', cmp.totals.aktobe)}${total('astana', cmp.totals.astana)}</div>
      <p class="verdict v-${cmp.better}">${esc(verdict)}</p>
      <details class="how"><summary>${esc(t('compare.howQ'))}</summary>
        ${hasEstimate ? `<p>${esc(t('compare.estimate'))}</p>` : ''}
        <p>${esc(t('compare.how'))} <a href="#/cities">${esc(t('compare.sources'))}</a></p>
      </details>
    </section>

    <section class="card reveal lad-study">
      <h2>${esc(t('ladder.study'))}</h2>
      <p>${esc(tr(ladder.study))}</p>
      <h2>${esc(t('ladder.employers'))}</h2>
      <div class="tags">${ladder.employers.map((e) => `<span class="tag">${esc(typeof e === 'string' ? e : tr(e))}</span>`).join('')}</div>
    </section>


    ${viewAction(ladder)}
    ${state.pulse.after ? '' : viewPulse('after')}
    </div>
    </div>`;
}

// Встречи этой лестницы, которые ещё не закончились (2 часа запаса)
const upcomingMeetings = (ladder) => state.data.meetings
  .filter((m) => m.ladderId === ladder.id && new Date(m.date) > new Date(Date.now() - 2 * 3600e3))
  .sort((a, b) => new Date(a.date) - new Date(b.date));

function viewMeetings(ladder) {
  const meetings = upcomingMeetings(ladder);
  return meetings.length
    ? meetings.map((m) => {
        const joined = state.joined.includes(m.id);
        const linkReady = m.url && Date.now() >= new Date(m.date).getTime() - 3600e3;
        return `
          <div class="meeting">
            <div>
              <div>${esc(t('action.meetInfo', { date: formatDate(m.date), minutes: m.minutes, role: tr(m.role) }))}
                ${m.test ? `<span class="badge">${esc(t('test.badge'))}</span>` : ''}</div>
              ${joined ? `<div class="muted small pop">✓ ${esc(t('action.joined'))}</div>` : ''}
              ${joined && linkReady ? `<a href="${esc(m.url)}" target="_blank" rel="noopener">${esc(m.url)}</a>` : ''}
            </div>
            ${joined ? '' : `<button class="btn" data-action="join" data-id="${esc(m.id)}">${esc(t('action.join'))}</button>`}
          </div>`;
      }).join('')
    : `<p class="muted">${esc(t('action.noMeetings'))}</p>`;
}

const STATUS_TEXT = { sent: 'action.sent', queued: 'action.queued', demo: 'action.demo' };

function viewAction(ladder, { picker = '' } = {}) {
  const flash = state.flash && state.flash.ladderId === ladder.id ? state.flash : null;
  state.flash = null;
  const ticket = flash ? `
      <div class="ok ticket pop" role="status">
        <div class="code-big">${esc(flash.code)}</div>
        ${esc(t('action.code', { code: flash.code }))}
        <div class="ticket-actions"><button type="button" class="btn small ghost" data-action="copy" data-text="${esc(flash.code)}">${esc(t('action.copy'))}</button></div>
        <span class="muted small">${esc(t(STATUS_TEXT[flash.status]))}</span>
        ${flash.status === 'demo' ? '' : `<span class="muted small ticket-how">${esc(t('code.how', { days: CONFIG.answerDays || 2 }))}</span>`}
      </div>` : '';

  return `
    <section class="card action${picker ? '' : ' reveal'}" id="action">
      ${picker || `<h2>${esc(t('action.title'))}</h2>`}

      <form id="ask" data-ladder="${esc(ladder.id)}" novalidate>
        <label class="field" for="question">${esc(t('action.askLabel'))}</label>
        <div class="field-wrap">
          <textarea id="question" name="question" maxlength="500" placeholder="${esc(t('action.askPlaceholder'))}"></textarea>
          <span class="char-count" id="q-count" aria-hidden="true">0/500</span>
        </div>
        <p class="muted small">${esc(t('action.noName'))}</p>
        <details class="how"><summary>${esc(t('action.noChatQ'))}</summary><p>${esc(t('action.noChat'))}</p></details>
        <p class="error" id="ask-error" role="alert" hidden></p>
        <button class="btn block" type="submit" style="margin-top:12px">${esc(t('action.send'))}</button>
      </form>
      ${ticket}

      <h3 class="sub-h">${esc(t('action.meet'))}</h3>
      <p class="muted small">${esc(t('action.safety'))}</p>
      <div id="meetings">${viewMeetings(ladder)}</div>
    </section>`;
}

// «Вопрос специалисту» отдельным экраном: выбрал сферу — и сразу форма, без длинной страницы лестницы
function viewAsk() {
  const ladders = state.data.ladders.filter((l) => !l.test);
  const ladder = ladderById(state.askLadder ?? state.plan?.ladderId);
  const picker = `
      <label class="field" for="ask-ladder">${esc(t('ask.sphere'))}</label>
      <select id="ask-ladder" data-action="ask-ladder">
        ${ladder ? '' : `<option value="" selected disabled>${esc(t('ask.pick'))}</option>`}
        ${ladders.map((l) => `<option value="${esc(l.id)}"${l.id === ladder?.id ? ' selected' : ''}>${esc(shortTitle(l))}</option>`).join('')}
      </select>`;
  return `
    <button class="link-btn" data-action="back">${esc(t('ladder.back'))}</button>
    <h1>${esc(t('hub.ask'))}</h1>
    <p class="lead">${esc(t('ask.lead'))}</p>
    ${ladder ? viewAction(ladder, { picker }) : `<section class="card action" id="action">${picker}</section>`}
    ${codeLink()}`;
}

// «Ступень 0» отдельным экраном: все возможности Актобе; подходящие по возрасту — сверху
function viewStepZero() {
  const age = state.answers?.grade ? ageFromGrade(state.answers.grade) : null;
  const fits = (o) => age == null || (age >= o.minAge && age <= (o.maxAge ?? 99));
  const all = state.data.opportunities;
  const list = [...all.filter(fits), ...all.filter((o) => !fits(o))];
  return `
    <button class="link-btn" data-action="back">${esc(t('ladder.back'))}</button>
    <h1>${esc(t('step0.title'))}</h1>
    <p class="lead">${esc(t('step0.lead'))}</p>
    <section class="card"><ul class="opps">${list.map(oppItem).join('')}</ul></section>`;
}

// Статус кода: есть ответ / ждём ответа / ждёт интернета / демо
function codeStatus(c) {
  if (findAnswer(c.code, state.data.answers)) return 'answered';
  if (state.outbox.some((x) => x.payload.code === c.code)) return 'queued';
  if (c.status === 'demo' || (!c.status && !formReady())) return 'demo';
  return 'waiting';
}

function viewMine() {
  if (!state.myCodes.length) return '';
  const rows = [...state.myCodes].reverse().map((c) => {
    const ladder = ladderById(c.ladderId);
    const status = codeStatus(c);
    const date = c.date ? dateText(c.date, { short: true }) : '';
    return `
      <li><button type="button" class="code-row" data-action="use-code" data-code="${esc(c.code)}">
        <code>${esc(c.code)}</code>
        <span class="code-meta">${esc([ladder ? shortTitle(ladder) : '', date].filter(Boolean).join(' · '))}</span>
        <span class="status st-${status}">${esc(t(`code.status.${status}`))}</span>
      </button></li>`;
  }).join('');
  return `<h3 class="sub-h">${esc(t('code.mine'))}</h3><ul class="code-list">${rows}</ul>`;
}

function viewCode(result = null, input = '') {
  let resultHtml = '';
  if (result === 'invalid') resultHtml = `<p class="error" role="alert" style="margin:12px 0 0">${esc(t('code.invalid'))}</p>`;
  else if (result === 'missing') resultHtml = `<p class="info pop" role="status">${esc(t('code.notFound'))}</p>`;
  else if (result === 'checking') resultHtml = `<p class="info" role="status">${esc(t('code.checking'))}</p>`;
  else if (result) {
    resultHtml = `<div class="ok pop" role="status"><b>${esc(tr(result.role))}</b> ${result.test ? `<span class="badge">${esc(t('test.badge'))}</span>` : ''}<p>${esc(tr(result.text))}</p></div>`;
  }
  return `
    <button class="link-btn" data-action="back">${esc(t('ladder.back'))}</button>
    <h1>${esc(t('code.title'))}</h1>
    <p class="muted">${esc(t('code.how', { days: CONFIG.answerDays || 2 }))}</p>
    <form id="code-form" class="card" novalidate>
      <input class="code-input" type="text" name="code" value="${esc(input)}" placeholder="${esc(t('code.placeholder'))}" autocomplete="off" autocapitalize="characters" aria-label="${esc(t('code.title'))}">
      <button class="btn block" type="submit" style="margin-top:12px">${esc(t('code.check'))}</button>
      ${resultHtml}
      <div id="mine">${viewMine()}</div>
    </form>
    ${state.myCodes.length ? viewTransfer() : ''}`;
}

// ---------- Перенос на другой телефон ----------
// Без аккаунта: прогресс упаковывается в ссылку (logic/transfer.js), её отправляют себе
const hasProgress = () => Boolean(state.answers || state.plan || state.myCodes.length);

function viewTransfer() {
  if (!hasProgress()) return '';
  return `
    <details class="card fold transfer">
      <summary>${esc(t('transfer.title'))}</summary>
      <p class="muted">${esc(t('transfer.text'))}</p>
      <button type="button" class="btn block ghost" data-action="transfer-share">${esc(t('transfer.button'))}</button>
      <p class="muted small">${esc(t('transfer.warn'))}</p>
    </details>`;
}

const transferLink = () => `${location.origin}${location.pathname}#/import/${encodeProgress(state)}`;

const knownForTransfer = () => ({
  ladderIds: state.data.ladders.map((l) => l.id),
  meetingIds: state.data.meetings.map((m) => m.id),
  interests: INTERESTS, values: VALUES, study: STUDY,
});

function viewImport() {
  const incoming = decodeProgress(currentRoute().param, knownForTransfer());
  if (!incoming || !(incoming.answers || incoming.plan || incoming.myCodes.length)) {
    return `
      <h1>${esc(t('transfer.importTitle'))}</h1>
      <p class="error" role="alert">${esc(t('transfer.bad'))}</p>
      <a class="btn block" href="#/">${esc(t('transfer.toHome'))}</a>`;
  }
  const plan = incoming.plan && ladderById(incoming.plan.ladderId);
  const items = [
    incoming.answers ? t('transfer.hasAnswers', { grade: incoming.answers.grade }) : '',
    plan ? t('transfer.hasPlan', { title: shortTitle(plan) }) : '',
    incoming.myCodes.length ? t('transfer.hasCodes', { n: incoming.myCodes.length, codes: incoming.myCodes.map((c) => c.code).join(', ') }) : '',
    incoming.joined.length ? t('transfer.hasMeetings', { n: incoming.joined.length }) : '',
  ].filter(Boolean);
  return `
    <h1>${esc(t('transfer.importTitle'))}</h1>
    <p class="lead">${esc(t('transfer.importText'))}</p>
    <div class="card"><ul class="limits">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
    ${hasProgress() ? `<p class="note">${esc(t('transfer.merge'))}</p>` : ''}
    <div class="stack">
      <button type="button" class="btn block" data-action="import-apply">${esc(t('transfer.apply'))}</button>
      <a class="btn block ghost" href="#/" data-action="import-cancel">${esc(t('transfer.cancel'))}</a>
    </div>`;
}

// ---------- Актобе и Астана в цифрах ----------
const metricValue = (m, v) => (m.unit === 'percent' ? `${String(v).replace('.', ',')}${NBSP}%` : money(v));
const extLink = (url, text) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;

function viewCities() {
  const { metrics, checked } = state.data.cities;
  const cards = metrics.map((m) => {
    const max = Math.max(m.aktobe, m.astana);
    const diff = m.unit === 'tenge' ? Math.round((m.astana / m.aktobe - 1) * 100) : null;
    const row = (city) => `
      <div class="cm-row ${city}">
        <span class="cm-city">${esc(t(`ladder.${city}`))}</span>
        <span class="cm-bar" aria-hidden="true"><i style="width:${((m[city] / max) * 100).toFixed(1)}%"></i></span>
        <b class="cm-val">${esc(metricValue(m, m[city]))}</b>
      </div>`;
    const links = m.urls.both
      ? extLink(m.urls.both, tr(m.source))
      : `${esc(tr(m.source))}: ${extLink(m.urls.aktobe, t('ladder.aktobe'))}, ${extLink(m.urls.astana, t('ladder.astana'))}`;
    return `
      <section class="card cm">
        <div class="cm-head"><h2>${esc(tr(m.label))}</h2>${diff != null ? `<span class="cm-diff">${esc(t('cities.diff', { n: diff > 0 ? `+${diff}` : String(diff) }))}</span>` : ''}</div>
        ${row('aktobe')}${row('astana')}
        <p class="cm-src">${esc(tr(m.period))} · ${esc(tr(m.note))}<br>${links}</p>
      </section>`;
  }).join('');

  // Сколько остаётся в месяц при средней зарплате — посчитано только из цифр выше
  const salary = metrics.find((m) => m.id === 'salary');
  const { costs } = state.data;
  const rows = [
    { key: 'aktobeRent', city: 'aktobe', sal: salary.aktobe, c: costs.aktobe, family: false },
    { key: 'aktobeFamily', city: 'aktobe', sal: salary.aktobe, c: costs.aktobe, family: true },
    { key: 'astanaRent', city: 'astana', sal: salary.astana, c: costs.astana, family: false },
  ].map((r) => ({ ...r, left: monthlyLeft(r.sal, r.c, r.family) }));
  const maxLeft = Math.max(...rows.map((r) => r.left), 1);
  const leftRows = rows.map((r) => `
    <div class="cm-row ${r.city}">
      <span class="cm-city">${esc(t(`cities.${r.key}`))}</span>
      <span class="cm-bar" aria-hidden="true"><i style="width:${((Math.max(0, r.left) / maxLeft) * 100).toFixed(1)}%"></i></span>
      <b class="cm-val">${esc(money(r.left))}</b>
      <span class="cm-calc">${esc([money(takeHome(r.sal)), r.family ? null : money(r.c.rent), money(r.c.living)].filter(Boolean).join(' − '))}</span>
    </div>`).join('');
  const [aRent, aFamily, sRent] = rows.map((r) => r.left);
  const verdict = [
    sRent > aRent ? t('cities.vAstana', { diff: money(sRent - aRent) }) : t('cities.vAktobe', { diff: money(aRent - sRent) }),
    sRent > aRent && aFamily > sRent ? t('cities.vFamily', { diff: money(aFamily - sRent) }) : '',
  ].filter(Boolean).join(' ');

  return `
    <button class="link-btn" data-action="back">${esc(t('ladder.back'))}</button>
    <h1>${esc(t('cities.title'))}</h1>
    ${viewDuel()}
    <h2 class="sec-h">${esc(t('cities.numbers'))}</h2>
    <p class="muted">${esc(t('cities.lead'))}</p>
    ${cards}
    <details class="card fold">
      <summary>${esc(t('cities.leftTitle'))}</summary>
      ${leftRows}
      <p class="verdict">${esc(verdict)}</p>
      <p class="muted small">${esc(t('cities.leftHow'))}</p>
    </details>
    <details class="card fold">
      <summary>${esc(t('cities.limitsTitle'))}</summary>
      <ul class="limits">${['l1', 'l2', 'l3', 'l4'].map((k) => `<li>${esc(t(`cities.${k}`))}</li>`).join('')}</ul>
    </details>
    ${viewFact()}
    <p class="muted small center">${esc(t('cities.checked', { date: dateText(`${checked}T12:00:00+05:00`, { year: true }) }))}</p>`;
}

// ---------- Анкета специалиста (для взрослых) ----------
// Настоящие зарплаты и истории со ступеней — то, чего не хватает лестницам. Уходит модератору в ту же форму.
const EXPERT_YEARS = ['0-1', '1-3', '3-5', '5-10', '10+'];
const BIZ_STAFF = ['solo', '2-5', '6-20', '20+'];

// Карточка-приглашение для взрослых: на главной и под лестницей
function expertCard(title, href) {
  return `
    <a class="card catalog-item expert-card" href="${esc(href)}">
      <span class="cat-ico" aria-hidden="true">${icon('people')}</span>
      <span class="cat-body"><b>${esc(title)}</b><span class="cat-meta">${esc(t('home.expertMeta'))}</span></span>
      <span class="arr" aria-hidden="true">→</span>
    </a>`;
}

function viewExpert(error = '', draft = {}) {
  const ladderId = draft.ladder ?? currentRoute().param;
  // «Торговля и бизнес» — отдельный вариант: предприниматель не стоит на одной лестнице, но школьникам важна его история
  const options = [...state.data.ladders.map((l) => [l.id, shortTitle(l)]), ['business', t('expert.business')], ['other', t('expert.other')]]
    .map(([id, title]) => `<option value="${esc(id)}" ${id === ladderId ? 'selected' : ''}>${esc(title)}</option>`).join('');
  const biz = ladderId === 'business';
  return `
    <button class="link-btn" data-action="back">${esc(t('ladder.back'))}</button>
    <h1>${esc(t('expert.title'))}</h1>
    <p class="lead">${esc(t('expert.lead'))}</p>
    <p class="note">${esc(t('expert.adult'))}</p>
    <form id="expert" class="card form" novalidate>
      ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
      <label class="field" for="ex-ladder">${esc(t('expert.ladder'))}</label>
      <select id="ex-ladder" name="ladder">${options}</select>
      <div id="ex-biz" class="biz-extra" ${biz ? '' : 'hidden'}>
        <p class="note">${esc(t('expert.bizNote'))}</p>
        <fieldset>
          <legend class="field">${esc(t('expert.bizStaff'))} <span class="opt-inline">${esc(t('pulse.optional'))}</span></legend>
          <div class="chips">${BIZ_STAFF.map((s) => chip('radio', 'staff', s, s === 'solo' ? t('expert.bizSolo') : s.replace('-', '–'), draft.staff === s)).join('')}</div>
        </fieldset>
      </div>
      <label class="field" for="ex-role">${esc(t('expert.role'))}</label>
      <input type="text" id="ex-role" name="role" maxlength="80" value="${esc(draft.role || '')}" placeholder="${esc(t('expert.rolePh'))}">
      <fieldset>
        <legend class="field">${esc(t('expert.years'))}</legend>
        <div class="chips">${EXPERT_YEARS.map((y) => chip('radio', 'years', y, t('expert.yearsN', { n: y.replace('-', '–') }), draft.years === y)).join('')}</div>
      </fieldset>
      <label class="field" for="ex-salary">${esc(t('expert.salary'))} <span class="opt-inline">${esc(t('pulse.optional'))}</span></label>
      <input type="text" id="ex-salary" name="salary" maxlength="40" value="${esc(draft.salary || '')}" placeholder="${esc(t('expert.salaryPh'))}">
      <label class="field" for="ex-story">${esc(t('expert.story'))}</label>
      <textarea id="ex-story" name="story" maxlength="600" placeholder="${esc(t('expert.storyPh'))}">${esc(draft.story || '')}</textarea>
      <label class="check"><input type="checkbox" name="ready" ${draft.ready ? 'checked' : ''}><span>${esc(t('expert.ready'))}</span></label>
      <label class="field" for="ex-contact">${esc(t('expert.contact'))} <span class="opt-inline">${esc(t('pulse.optional'))}</span></label>
      <input type="text" id="ex-contact" name="contact" maxlength="60" value="${esc(draft.contact || '')}" placeholder="${esc(t('expert.contactPh'))}">
      <p class="muted small">${esc(t('expert.contactNote'))}</p>
      <label class="check"><input type="checkbox" name="consent" ${draft.consent ? 'checked' : ''}><span>${esc(t('expert.consent'))}</span></label>
      <button class="btn block" type="submit">${esc(t('expert.send'))}</button>
    </form>`;
}

function viewExpertDone(status) {
  return `
    <h1>${esc(t('expert.title'))}</h1>
    <div class="ok ticket pop" role="status">
      <b>${esc(t('expert.thanks'))}</b>
      <p class="muted small">${esc(t(`expert.st.${status}`))}</p>
    </div>
    <div class="stack" style="margin-top:16px">
      <a class="btn block ghost" href="#/ladders">${esc(t('home.all'))}</a>
    </div>`;
}

// ---------- Откуда данные (#/proof) ----------
// Всё, на чём стоит сайт, на одной странице: источники зарплат считаются из ladders.json и cities.json,
// интервью, опрос и события — из data/proof.json. Там же — что ещё не проверено.
const isoFromDots = (d) => (/^\d{2}\.\d{2}\.\d{4}$/.test(d) ? d.split('.').reverse().join('-') : null);
const dayText = (iso) => dateText(`${iso}T12:00:00+05:00`, { year: true });

function viewProof() {
  const { proof, cities } = state.data;
  const real = state.data.ladders.filter((l) => !l.test);
  const steps = real.reduce((n, l) => n + l.steps.length, 0);
  const txt = (v) => (typeof v === 'string' ? v : tr(v));

  const ladders = real.map((l) => {
    const latest = l.sources.map((s) => isoFromDots(txt(s.date))).filter(Boolean).sort().at(-1);
    const est = l.steps.filter((s) => s.estimate).length;
    return `
      <a class="card catalog-item" href="#/ladder/${esc(l.id)}">
        ${ladderIcon(l.id)}
        <span class="cat-body"><b>${esc(shortTitle(l))}</b>
          <span class="cat-meta">${esc(t('proof.ladderMeta', { n: l.sources.length, date: latest ? dayText(latest) : '—', est, steps: l.steps.length }))}</span></span>
        <span class="arr" aria-hidden="true">→</span>
      </a>`;
  }).join('');

  const interviews = proof.interviews.map((x) => `
      <div class="card proof-item">
        <b>${esc(tr(x.who))}</b>
        <span class="proof-meta">${esc(tr(x.how))} · ${icon('check')}${esc(t('proof.consentShort'))}</span>
        <p>${x.ladder ? `<a href="#/ladder/${esc(x.ladder)}">${esc(tr(x.used))}</a>` : esc(tr(x.used))}</p>
      </div>`).join('');

  const events = proof.events.map((x) => `
      <div class="card proof-item">
        <span class="proof-meta">${esc(x.date)}</span>
        <b>${esc(tr(x.what))}</b>
        <p><span class="muted">${esc(t('proof.changed'))}:</span> ${esc(tr(x.changed))}</p>
      </div>`).join('');

  return `
    <button class="link-btn" data-action="back">${esc(t('ladder.back'))}</button>
    <h1>${esc(t('proof.title'))}</h1>
    <p class="lead">${esc(t('proof.lead'))}</p>

    <section class="card">
      <h2>${esc(t('proof.how'))}</h2>
      <ol class="proof-points">${proof.principles.map((x) => `<li>${esc(tr(x))}</li>`).join('')}</ol>
    </section>

    <section class="card">
      <h2>${esc(tr(proof.survey.title))}</h2>
      <div class="proof-stats">${proof.survey.items.map((x) => `<div class="pstat"><b>${esc(x.num)}</b><span>${esc(tr(x.text))}</span></div>`).join('')}</div>
      <p class="muted small">${esc(tr(proof.survey.how))}</p>
    </section>

    <h2 class="sec-h">${esc(t('proof.salaries', { sources: sourceCount(), steps }))}</h2>
    <p class="muted">${esc(t('proof.salariesLead'))}</p>
    ${ladders}
    <a class="card catalog-item" href="#/cities">
      <span class="cat-ico" aria-hidden="true">${icon('scale')}</span>
      <span class="cat-body"><b>${esc(t('proof.cities'))}</b><span class="cat-meta">${esc(t('proof.citiesMeta', { date: dayText(cities.checked) }))}</span></span>
      <span class="arr" aria-hidden="true">→</span>
    </a>

    <h2 class="sec-h">${esc(t('proof.interviews', { n: proof.interviews.length }))}</h2>
    ${interviews}
    <p class="muted small">${esc(tr(proof.consent))}</p>

    <h2 class="sec-h">${esc(t('proof.students'))}</h2>
    ${events}

    <h2 class="sec-h">${esc(t('proof.notYet'))}</h2>
    <ul class="card limits">${proof.notYet.map((x) => `<li>${esc(tr(x))}</li>`).join('')}</ul>

    <p class="center">${extLink(proof.journal, t('proof.journal'))}</p>
    <p class="muted small center">${esc(t('proof.checked', { date: dayText(proof.checked) }))}</p>`;
}

// ---------- Режим для жюри (#/jury) ----------
// Главный сценарий за минуту: 8 шагов, каждый открывает свой экран, листаются сами (можно паузу).
// Ответы анкеты для тура — только в памяти: на телефоне ничего не сохраняется,
// статистика во время тура не отправляется. «Выйти» возвращает ответы, которые были.
const JURY_MS = 7500;
const JURY_ABOUT = {
  ru: 'собираю роботов, люблю физику, но химию не люблю',
  kk: 'робот құрастырамын, физика ұнайды, бірақ химия ұнамайды',
};
const JURY_STEPS = [
  { hash: '#/' },
  { hash: '#/quiz', target: '#about' },
  { hash: '#/results' },
  { hash: '#/ladder/metallurgy', target: '.story' },
  { hash: '#/ladder/metallurgy', target: '#lad-compare' },
  { hash: '#/step0' },
  { hash: '#/ask' },
  { hash: '#/proof' },
];

function startTour() {
  state.answers = { grade: 9, interests: ['tech'], value: 'money', study: 'any', about: JURY_ABOUT[state.lang] || JURY_ABOUT.ru };
  state.tour = { i: 0, playing: true, timer: 0 };
  goTour(0, { replace: true });
}

function goTour(i, { replace = false } = {}) {
  const tour = state.tour;
  if (!tour) return;
  clearTimeout(tour.timer);
  tour.i = Math.max(0, Math.min(JURY_STEPS.length - 1, i));
  const { hash } = JURY_STEPS[tour.i];
  if (location.hash === hash) { render(); afterNavigate(); } else if (replace) location.replace(hash); else location.hash = hash;
  if (tour.playing && tour.i < JURY_STEPS.length - 1) tour.timer = setTimeout(() => goTour(tour.i + 1), JURY_MS);
}

function pauseTour() {
  if (!state.tour?.playing) return;
  clearTimeout(state.tour.timer);
  state.tour.playing = false;
  renderTour();
}

function endTour() {
  if (!state.tour) return;
  clearTimeout(state.tour.timer);
  state.tour = null;
  state.answers = store.get('answers', null); // вернуть настоящие ответы этого телефона
  if (location.hash === '#/' || location.hash === '') { render(); afterNavigate(); } else location.hash = '#/';
}

// Плашка тура внизу экрана: шаг, текст, кнопки
function renderTour() {
  let box = document.getElementById('tour');
  document.body.classList.toggle('touring', Boolean(state.tour));
  if (!state.tour) { box?.remove(); return; }
  if (!box) {
    box = document.createElement('section');
    box.id = 'tour';
    box.className = 'tour';
    document.body.append(box);
  }
  box.setAttribute('aria-label', t('jury.label'));
  const { i, playing } = state.tour;
  const last = i === JURY_STEPS.length - 1;
  box.classList.toggle('playing', playing && !last);
  box.innerHTML = `
    <div class="tour-bar" aria-hidden="true"><i style="width:${((i + 1) / JURY_STEPS.length) * 100}%"></i></div>
    <p class="tour-text" aria-live="polite"><b>${i + 1}/${JURY_STEPS.length}</b> ${esc(t(`jury.s${i + 1}`))}</p>
    <div class="tour-btns">
      <button type="button" class="btn small ghost" data-action="tour-exit">${esc(t('jury.exit'))}</button>
      ${i > 0 ? `<button type="button" class="btn small ghost" data-action="tour-prev">${esc(t('jury.back'))}</button>` : ''}
      ${playing && !last ? `<button type="button" class="btn small ghost" data-action="tour-pause">${esc(t('jury.pause'))}</button>` : ''}
      <button type="button" class="btn small" data-action="${last ? 'tour-exit' : 'tour-next'}">${esc(t(last ? 'jury.done' : 'jury.next'))}<span class="arr" aria-hidden="true">→</span></button>
    </div>`;
}

// После перехода: прокрутить к блоку, о котором говорит шаг тура
function tourScroll() {
  const step = state.tour && JURY_STEPS[state.tour.i];
  if (!step?.target || location.hash !== step.hash) return;
  const el = document.querySelector(step.target);
  if (el) el.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
}

// ---------- Для команды: тест удобства, метрика ----------
// Всё здесь остаётся на телефоне команды; в форму ничего не уходит.
function viewTeam() {
  const link = (href, title, meta) => `
    <a class="card catalog-item" href="${href}">
      <span class="cat-body"><b>${esc(title)}</b><span class="cat-meta">${esc(meta)}</span></span>
      <span class="arr" aria-hidden="true">→</span>
    </a>`;
  return `
    <button class="link-btn" data-action="back">${esc(t('ladder.back'))}</button>
    <h1>${esc(t('team.title'))}</h1>
    <p class="lead">${esc(t('team.lead'))}</p>
    ${link('#/test', t('team.test'), t('team.testMeta', { n: state.tests.length }))}
    ${link('#/stats', t('team.stats'), t('team.statsMeta'))}
    ${link('#/expert', t('team.expert'), t('team.expertMeta'))}
    ${link('#/cities', t('cities.title'), t('home.citiesMeta'))}
    <div class="card">
      <label class="check"><input type="checkbox" data-action="no-track" ${state.noTrack ? 'checked' : ''}><span>${esc(t('team.noTrack'))}</span></label>
      <p class="muted small">${esc(t('team.noTrackNote'))}</p>
    </div>`;
}

const secs = (ms) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function viewTest(error = '') {
  const d = state.testDraft;
  if (d?.stage === 'tasks') return viewTestTasks();
  if (d?.stage === 'sus') return viewTestSus(error);
  return viewTestSetup(error);
}

function viewTestSetup(error) {
  const lastRound = Math.max(1, ...state.tests.map((s) => s.round));
  const radios = (name, list, picked, label = String) => list.map((v) => chip('radio', name, v, label(v), v === picked)).join('');
  return `
    <button class="link-btn" data-action="back">${esc(t('ladder.back'))}</button>
    <h1>${esc(t('test.title'))}</h1>
    <p class="lead">${esc(t('test.lead'))}</p>
    <form id="test-setup" class="card form" novalidate>
      ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
      <fieldset><legend class="field">${esc(t('test.round'))}</legend>
        <div class="chips">${radios('round', [1, 2], lastRound, (n) => t('test.roundN', { n }))}</div></fieldset>
      <fieldset><legend class="field">${esc(t('test.grade'))}</legend>
        <div class="chips grades">${radios('grade', [7, 8, 9, 10, 11], null)}</div></fieldset>
      <label class="field" for="t-device">${esc(t('test.device'))}</label>
      <input type="text" id="t-device" name="device" maxlength="40" placeholder="${esc(t('test.devicePh'))}">
      <fieldset><legend class="field">${esc(t('test.lang'))}</legend>
        <div class="chips">${radios('lang', ['kk', 'ru'], state.lang, (l) => (l === 'kk' ? 'Қазақша' : 'Русский'))}</div></fieldset>
      <button class="btn block" type="submit">${esc(t('test.start'))}</button>
      <p class="muted small">${esc(t('test.anon', { id: `P${state.tests.length + 1}` }))}</p>
    </form>
    <h2 class="sub-h">${esc(t('test.summary'))}</h2>
    ${viewTestSummary()}`;
}

function viewTestTasks() {
  const d = state.testDraft;
  const items = TASKS.map((task, i) => {
    const res = d.tasks[task];
    let body;
    if (res) {
      body = `<p class="task-res r-${res.result}">${esc(t(`test.r.${res.result}`))} · ${esc(secs(res.ms))}
        <button type="button" class="link-btn" data-action="test-redo" data-task="${task}">${esc(t('test.redo'))}</button></p>`;
    } else if (d.running?.task === task) {
      body = `<div class="timer" id="timer" aria-live="off">${esc(secs(Date.now() - d.running.start))}</div>
        <div class="res-btns">${RESULTS.map((r) => `<button type="button" class="btn small ${r === 'ok' ? '' : 'ghost'}" data-action="test-result" data-r="${r}">${esc(t(`test.r.${r}`))}</button>`).join('')}</div>`;
    } else {
      body = `<button type="button" class="btn small" data-action="test-start" data-task="${task}" ${d.running ? 'disabled' : ''}>${esc(t('test.go'))}</button>`;
    }
    return `
      <li class="card task${res ? ' done' : ''}">
        <h3>${i + 1}. ${esc(t(`test.task.${task}`))}</h3>
        <p class="muted small">${esc(t(`test.ok.${task}`))}</p>
        ${body}
      </li>`;
  }).join('');
  const ready = TASKS.every((task) => d.tasks[task]);
  return `
    <h1>${esc(t('test.tasksTitle', { id: d.id }))}</h1>
    <p class="muted">${esc(t('test.tasksLead'))}</p>
    <ol class="tasks">${items}</ol>
    <button type="button" class="btn block" data-action="test-next" ${ready ? '' : 'disabled'}>${esc(t('test.next'))}<span class="arr" aria-hidden="true">→</span></button>
    <button type="button" class="link-btn" data-action="test-cancel">${esc(t('test.cancel'))}</button>`;
}

function viewTestSus(error) {
  const d = state.testDraft;
  const qs = Array.from({ length: 10 }, (_, i) => `
    <div class="card q">
      <fieldset>
        <legend>${i + 1}. ${esc(t(`sus.q${i + 1}`))}</legend>
        <div class="chips scale">${[1, 2, 3, 4, 5].map((n) => chip('radio', `s${i + 1}`, n, String(n), d.sus?.[i] === n)).join('')}</div>
        <div class="scale-ends" aria-hidden="true"><span>${esc(t('sus.low'))}</span><span>${esc(t('sus.high'))}</span></div>
      </fieldset>
    </div>`).join('');
  return `
    <h1>${esc(t('test.susTitle', { id: d.id }))}</h1>
    <p class="muted">${esc(t('test.susLead'))}</p>
    <form id="test-sus" novalidate>
      ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
      ${qs}
      <div class="card">
        <label class="field" for="t-notes">${esc(t('test.notes'))}</label>
        <textarea id="t-notes" name="notes" maxlength="600" placeholder="${esc(t('test.notesPh'))}">${esc(d.notes || '')}</textarea>
      </div>
      <button class="btn block" type="submit">${esc(t('test.save'))}</button>
    </form>`;
}

function viewTestSummary() {
  if (!state.tests.length) return `<p class="muted">${esc(t('test.none'))}</p>`;
  const rounds = summarizeTests(state.tests).map((r) => {
    const rows = TASKS.map((task, i) => {
      const x = r.tasks[task];
      return `<tr><td>${i + 1}. ${esc(t(`test.short.${task}`))}</td><td>${x.success == null ? '—' : `${x.success}%`}</td><td>${x.seconds == null ? '—' : esc(t('test.sec', { n: x.seconds }))}</td></tr>`;
    }).join('');
    return `
      <section class="card">
        <h3>${esc(t('test.roundN', { n: r.round }))} · ${esc(t('test.people', { n: r.people }))}</h3>
        <p class="sus-big">SUS <b>${r.sus == null ? '—' : String(r.sus).replace('.', ',')}</b>
          ${r.level ? `<span class="sus-lvl l-${r.level}">${esc(t(`sus.level.${r.level}`))}</span>` : ''}</p>
        <table class="tbl"><thead><tr><th>${esc(t('test.col.task'))}</th><th>${esc(t('test.col.ok'))}</th><th>${esc(t('test.col.time'))}</th></tr></thead><tbody>${rows}</tbody></table>
      </section>`;
  }).join('');
  const list = state.tests.map((s) => `<li><b>${esc(s.id)}</b> · ${esc(t('test.roundN', { n: s.round }))} · ${esc(String(s.grade))} · ${esc(s.lang)} · SUS ${String(susScore(s.sus) ?? '—').replace('.', ',')}</li>`).join('');
  return `
    ${rounds}
    <ul class="muted small test-list">${list}</ul>
    <div class="stack">
      <button type="button" class="btn block ghost" data-action="test-copy">${esc(t('test.copy'))}</button>
      <button type="button" class="btn block ghost danger" data-action="test-clear">${esc(t('test.clear'))}</button>
    </div>`;
}

function viewStats(error = '') {
  const s = state.stats;
  return `
    <button class="link-btn" data-action="back">${esc(t('ladder.back'))}</button>
    <h1>${esc(t('stats.title'))}</h1>
    <p class="lead">${esc(t('stats.lead'))}</p>
    <ol class="muted small how-list"><li>${esc(t('stats.how1'))}</li><li>${esc(t('stats.how2'))}</li></ol>
    <label class="btn block ghost file-btn">${esc(t('stats.pick'))}<input type="file" id="stats-file" accept=".csv,text/csv"></label>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
    ${s ? viewStatsResult(s) : ''}`;
}

const ladderName = (id) => {
  const l = ladderById(id);
  return l ? shortTitle(l) : id;
};

function viewStatsResult(s) {
  const num = (v) => (v == null ? '—' : String(v).replace('.', ','));
  const dl = (pairs) => `<dl class="kv">${pairs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
  const top = (obj, name = String) => Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${name(k)}: ${v}`).join(' · ') || '—';
  const target = CONFIG.metricTarget;
  return `
    <section class="card metric pop">
      <div class="metric-num">${s.rate == null ? '—' : `${s.rate}%`}</div>
      <p><b>${esc(t('stats.rate'))}</b></p>
      <p class="muted small">${esc(t('stats.rateOf', { action: s.action, match: s.match }))}${target ? ` · ${esc(t('stats.target', { n: target }))}` : ''}</p>
    </section>
    <section class="card">
      <h2>${esc(t('stats.counts'))}</h2>
      ${dl([
        [t('stats.match'), s.match], [t('stats.action'), s.action], [t('stats.questions'), s.questions],
        [t('stats.meetings'), s.meetings], [t('stats.plan'), s.plan], [t('stats.step0'), s.step0],
        [t('stats.share'), s.share], [t('stats.experts'), s.experts],
      ])}
    </section>
    <section class="card">
      <h2>${esc(t('stats.pulse'))}</h2>
      ${dl([
        [t('stats.before'), `${num(s.pulse.before)} (n=${s.pulse.beforeN})`],
        [t('stats.after'), `${num(s.pulse.after)} (n=${s.pulse.afterN})`],
        [t('stats.change'), `${s.pulse.change > 0 ? '+' : ''}${num(s.pulse.change)} (n=${s.pulse.pairsN})`],
      ])}
    </section>
    <section class="card">
      <h2>${esc(t('stats.who'))}</h2>
      ${dl([
        [t('stats.grades'), top(s.grades, (g) => t('stats.grade', { n: g }))],
        [t('stats.top'), top(s.topLadders, ladderName)],
        [t('stats.asked'), top(s.asked, ladderName)],
      ])}
    </section>
    <p class="muted small">${esc(t('stats.period', { from: s.first || '—', to: s.last || '—', rows: s.rows }))}</p>
    <p class="muted small">${esc(t('stats.honest'))}</p>
    <button type="button" class="btn block ghost" data-action="stats-copy">${esc(t('stats.copy'))}</button>`;
}

function statsText(s) {
  return [
    t('stats.title'),
    t('stats.period', { from: s.first || '—', to: s.last || '—', rows: s.rows }),
    `${t('stats.rate')}: ${s.rate ?? '—'}% (${t('stats.rateOf', { action: s.action, match: s.match })})`,
    `${t('stats.questions')}: ${s.questions}; ${t('stats.meetings')}: ${s.meetings}; ${t('stats.plan')}: ${s.plan}; ${t('stats.step0')}: ${s.step0}; ${t('stats.share')}: ${s.share}; ${t('stats.experts')}: ${s.experts}`,
    `${t('stats.before')}: ${s.pulse.before ?? '—'} (n=${s.pulse.beforeN}); ${t('stats.after')}: ${s.pulse.after ?? '—'} (n=${s.pulse.afterN}); ${t('stats.change')}: ${s.pulse.change ?? '—'} (n=${s.pulse.pairsN})`,
  ].join('\n');
}

function viewFooter() {
  const complaint = CONFIG.complaintUrl
    ? `<a href="${esc(CONFIG.complaintUrl)}" target="_blank" rel="noopener">${esc(t('footer.complaint'))}</a>`
    : '';
  return `
    <p class="foot-links"><a class="foot-expert" href="#/expert">${esc(t('footer.expert'))}</a><a href="#/proof">${esc(t('footer.proof'))}</a><a href="#/jury">${esc(t('footer.jury'))}</a><a href="#/team">${esc(t('footer.team'))}</a>${complaint}</p>
    <details class="foot-privacy"><summary>${esc(t('footer.privacyShort'))}</summary><p>${esc(t('footer.privacy'))}</p></details>`;
}

// ---------- Анимации ----------
// Плавно меняет число за duration мс (кривая ease-out)
function tween(duration, fn) {
  const start = performance.now();
  const frame = (now) => {
    const p = Math.min(1, (now - start) / duration);
    fn(1 - (1 - p) ** 3);
    if (p < 1) requestAnimationFrame(frame);
  };
  fn(0);
  requestAnimationFrame(frame);
}

// Счётчики сумм и полоски итогов: от data-from к итоговому значению
function runTweens(root) {
  if (calm()) return;
  root.querySelectorAll('[data-count]').forEach((el) => {
    const to = Number(el.dataset.count);
    const from = Number(el.dataset.from);
    if (from === to) return;
    tween(800, (p) => { el.textContent = bigMoney(from + (to - from) * p); });
  });
  root.querySelectorAll('[data-scale]').forEach((el) => {
    const to = Number(el.dataset.scale);
    const from = Number(el.dataset.from);
    if (from === to) return;
    el.style.transition = 'none';
    el.style.transform = `scaleX(${from})`;
    el.getBoundingClientRect(); // зафиксировать начальное состояние перед переходом
    el.style.transition = '';
    el.style.transform = `scaleX(${to})`;
  });
}

// Карточки видны сразу, без «выплывания» при прокрутке; счётчики итогов запускаются при показе экрана.
function setupReveal() {
  app.querySelectorAll('.reveal').forEach((el) => { el.classList.add('in'); runTweens(el); });
}

// Прогресс анкеты: полоска в шапке, счётчик и галочки у отвеченных вопросов
function updateQuizProgress() {
  const bar = document.getElementById('progress');
  const form = document.getElementById('quiz');
  bar.hidden = !form;
  if (!form) return;
  const names = ['grade', 'interests', 'value', 'study'];
  let done = 0;
  // интересы, найденные в тексте «о себе», подсвечиваем на кнопках (но не отмечаем за школьника)
  form.querySelectorAll('[name="interests"]').forEach((input) => {
    input.closest('.chip').classList.toggle('suggested', (state.about?.tags[input.value] || 0) > 0);
  });
  form.querySelectorAll('.q').forEach((card, i) => {
    const picked = Boolean(form.querySelector(`[name="${names[i]}"]:checked`));
    const answered = picked || (names[i] === 'interests' && hasPositive(state.about));
    card.classList.toggle('done', answered);
    if (answered) done += 1;
  });
  bar.style.setProperty('--p', done / names.length);
  const counter = document.getElementById('quiz-count');
  if (counter) counter.textContent = `${done} / ${names.length}`;
}

// ---------- Отрисовка и маршрутизация ----------
function currentRoute() {
  const [page = '', param = ''] = location.hash.replace(/^#\/?/, '').split('/');
  return { page, param };
}

function route() {
  const { page, param } = currentRoute();
  switch (page) {
    case 'quiz': return viewQuiz();
    case 'results': return viewResults();
    case 'ladders': return viewAll();
    case 'ladder': return viewLadder(param);
    case 'plan': return viewPlan();
    case 'code': return viewCode();
    case 'ask': return viewAsk();
    case 'step0': return viewStepZero();
    case 'cities': return viewCities();
    case 'expert': return viewExpert();
    case 'team': return viewTeam();
    case 'test': return viewTest();
    case 'stats': return viewStats();
    case 'import': return viewImport();
    case 'proof': return viewProof();
    default: return viewHome();
  }
}

// animate: экран открыт заново — элементы появляются по очереди
function paint(html, animate = false) {
  app.classList.toggle('enter', animate && !calm());
  app.innerHTML = html;
  if (animate) [...app.children].forEach((el, i) => el.style.setProperty('--i', Math.min(i, 8)));
  updateQuizProgress();
  setupReveal();
}

function render({ keepScroll = false, animate = !keepScroll } = {}) {
  if (currentRoute().page === 'jury') { startTour(); return; }
  const y = window.scrollY;
  document.documentElement.lang = state.lang;
  document.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === state.lang)));
  document.querySelector('.lang').dataset.active = state.lang;
  updateThemeButton();
  document.title = `${t('app.name')} — ${t('app.tagline')}`;
  state.entering = animate;
  app.dataset.view = currentRoute().page || 'home';
  paint(route(), animate);
  document.documentElement.style.setProperty('--top-h', `${document.querySelector('.top').offsetHeight}px`);
  document.getElementById('foot').innerHTML = viewFooter();
  setupTestTimer();
  renderTour();
  if (keepScroll) window.scrollTo(0, y);
}

// ---------- Отправка в форму (если подключена) ----------
const formReady = () => Boolean(CONFIG.questionForm?.url);

// Одна запись в Google Form. Ошибка (нет сети, 15 секунд без ответа) — запись остаётся в очереди.
async function postToForm(payload) {
  const form = CONFIG.questionForm;
  const body = new FormData();
  for (const [key, entry] of Object.entries(form.fields)) {
    if (entry && payload[key] != null && payload[key] !== '') body.append(entry, String(payload[key]));
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    // no-cors: Google Form не отдаёт ответ браузеру, но принимает данные
    await fetch(form.url, { method: 'POST', mode: 'no-cors', body, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Очередь отправляется по одной записи за раз; новые записи ждут своей очереди
let flushing = Promise.resolve();
function flushOutbox() {
  flushing = flushing.then(async () => {
    if (!formReady() || !state.outbox.length || !navigator.onLine) return;
    const { sent } = await flush(state.outbox, postToForm);
    if (!sent.length) return;
    const ids = new Set(sent.map((x) => x.id));
    state.outbox = state.outbox.filter((x) => !ids.has(x.id));
    store.set('outbox', state.outbox);
    const codes = new Set(sent.filter((x) => x.payload.type === 'question').map((x) => x.payload.code));
    if (codes.size) {
      state.myCodes = state.myCodes.map((c) => (codes.has(c.code) ? { ...c, status: 'sent' } : c));
      store.set('myCodes', state.myCodes);
      if (currentRoute().page === 'code') refreshLive();
    }
  }).catch(() => {});
  return flushing;
}

// Отправить запись: 'sent' — ушла, 'queued' — ждёт интернета, 'demo' — форма не подключена
async function submit(payload) {
  if (!formReady()) return 'demo';
  state.outbox = enqueue(state.outbox, payload);
  const { id } = state.outbox.at(-1);
  store.set('outbox', state.outbox);
  await flushOutbox();
  return state.outbox.some((x) => x.id === id) ? 'queued' : 'sent';
}

// Анонимная статистика для метрики: без имени, без текста анкеты, без номера устройства.
// Телефоны команды (отмечены в #/team) статистику не отправляют, чтобы не портить метрику.
function track(type, data = {}) {
  if (!formReady() || state.noTrack || state.tour) return;
  submit({ type, code: '', ladder: '', step: '', text: '', ...data });
}

function trackOnce(key, type, data) {
  if (!formReady() || state.noTrack || state.tour || state.tracked[key]) return;
  state.tracked = { ...state.tracked, [key]: true };
  store.set('tracked', state.tracked);
  track(type, data);
}

// ---------- Показать родителям ----------
function shareText(ladder) {
  const cmp = compareLadder(ladder, state.data.costs, { aktobeWithFamily: state.withFamily });
  const steps = ladder.steps.map((s) => {
    const when = s.yearsFrom === 0 ? t('ladder.yearStart') : t('ladder.year', { n: s.yearsFrom });
    return `• ${tr(s.title)} (${when}): ${range(s.salaryAktobe)}`;
  });
  const url = `${location.origin}${location.pathname}#/ladder/${ladder.id}`;
  return [
    `${t('share.title')}`,
    tr(ladder.title),
    '',
    ...steps,
    '',
    t('share.compare', { years: cmp.years, aktobe: bigMoney(cmp.totals.aktobe), astana: bigMoney(cmp.totals.astana) }),
    Math.min(cmp.totals.aktobe, cmp.totals.astana) < 0 ? t('share.minus') : '',
    ladder.test ? t('share.test') : ladder.steps.some((s) => s.estimate) ? t('share.estimate') : '',
    '',
    t('share.cta'),
    url,
  ].filter((line, i, all) => line !== '' || (all[i - 1] !== '' && i > 0)).join('\n');
}

async function shareLadder(ladder) {
  const text = shareText(ladder);
  let shared = false;
  if (navigator.share) {
    try {
      await navigator.share({ title: t('app.name'), text });
      shared = true;
    } catch (err) {
      if (err?.name === 'AbortError') return; // школьник передумал
    }
  }
  if (!shared) window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  if (!state.shared.includes(ladder.id)) {
    state.shared = [...state.shared, ladder.id];
    store.set('shared', state.shared);
  }
  trackOnce(`share:${ladder.id}`, 'share', { ladder: ladder.id });
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;opacity:0';
    document.body.append(field);
    field.select();
    const ok = document.execCommand('copy');
    field.remove();
    return ok;
  }
}

function newCode() {
  const used = new Set(state.myCodes.map((c) => c.code));
  let code = generateCode();
  while (used.has(code)) code = generateCode();
  return code;
}

// ---------- Тема ----------
// Выбор пользователя хранится на телефоне; пока он не выбрал — как в системе.
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
const currentTheme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  updateThemeButton();
}
function updateThemeButton() {
  const btn = document.querySelector('[data-theme-toggle]');
  if (!btn) return;
  const label = t(currentTheme() === 'dark' ? 'theme.toLight' : 'theme.toDark');
  btn.setAttribute('aria-label', label);
  btn.title = label;
}
// Плавная смена: новая тема раскрывается кругом от кнопки (View Transitions).
// Где браузер этого не умеет — цвета плавно перетекают за 0,35 с.
// При «меньше движения» и на слабых телефонах — сразу, без анимации.
function switchTheme(theme, from) {
  if (calm()) { applyTheme(theme); return; }
  const root = document.documentElement;
  if (!document.startViewTransition) {
    root.classList.add('theme-fade');
    applyTheme(theme);
    setTimeout(() => root.classList.remove('theme-fade'), 400);
    return;
  }
  const r = from.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const vt = document.startViewTransition(() => applyTheme(theme));
  vt.ready.then(() => {
    root.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 550, easing: 'cubic-bezier(.22, 1, .36, 1)', pseudoElement: '::view-transition-new(root)' },
    );
  }).catch(() => {});
}
darkQuery.addEventListener?.('change', (e) => {
  if (!store.get('theme', null)) applyTheme(e.matches ? 'dark' : 'light');
});

// ---------- События ----------
document.addEventListener('click', async (e) => {
  const themeBtn = e.target.closest('[data-theme-toggle]');
  if (themeBtn) {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    store.set('theme', next);
    switchTheme(next, themeBtn);
    return;
  }
  const langBtn = e.target.closest('[data-lang]');
  if (langBtn) {
    state.lang = langBtn.dataset.lang;
    store.set('lang', state.lang);
    render({ keepScroll: true });
    return;
  }
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;

  if (action === 'tour-next') goTour(state.tour.i + 1);
  if (action === 'tour-prev') goTour(state.tour.i - 1);
  if (action === 'tour-pause') pauseTour();
  if (action === 'tour-exit') endTour();

  if (action === 'back') {
    if (history.length > 1) history.back(); else location.hash = '#/results';
  }
  if (action === 'join') {
    const meeting = state.data.meetings.find((m) => m.id === el.dataset.id);
    if (!meeting) return;
    state.joined = [...new Set([...state.joined, meeting.id])];
    store.set('joined', state.joined);
    // запись уходит модератору (или ждёт интернета); экран обновляем сразу, не стирая текст вопроса
    // тестовая встреча: только отметка на телефоне — ни записи модератору, ни счёта в метрике action / match
    if (!meeting.test) {
      submit({ type: 'meeting', code: newCode(), ladder: meeting.ladderId, step: '', text: meeting.id });
      trackOnce('action', 'action', { ladder: meeting.ladderId }); // числитель метрики: первое реальное действие с телефона
    }
    const box = document.getElementById('meetings');
    const ladder = ladderById(meeting.ladderId);
    if (box && ladder) box.innerHTML = viewMeetings(ladder);
  }
  if (action === 'use-code') {
    const code = el.dataset.code;
    await checkCode(code);
  }
  if (action === 'set-plan') {
    state.plan = { ladderId: el.dataset.id, step0: false };
    store.set('plan', state.plan);
    trackOnce(`plan:${el.dataset.id}`, 'plan', { ladder: el.dataset.id });
    location.hash = '#/plan';
  }
  if (action === 'share') {
    const ladder = ladderById(el.dataset.id);
    if (!ladder) return;
    await shareLadder(ladder);
    if (currentRoute().page === 'plan') render({ keepScroll: true, animate: false });
  }
  if (action === 'jump') {
    document.getElementById(el.dataset.target)?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
  }
  if (action === 'go-action') {
    state.scrollTarget = 'action';
    location.hash = `#/ladder/${el.dataset.id}`;
  }
  if (action === 'copy') {
    const ok = await copyText(el.dataset.text);
    if (!ok) {
      // браузер не дал доступ к буферу — выделяем код, чтобы скопировать вручную
      const codeEl = el.closest('.ticket')?.querySelector('.code-big');
      if (codeEl) window.getSelection().selectAllChildren(codeEl);
    }
    const label = el.dataset.label || el.textContent;
    el.dataset.label = label;
    el.textContent = t(ok ? 'action.copied' : 'action.copyManual');
    setTimeout(() => { el.textContent = label; }, 2500);
  }
  // ----- перенос на другой телефон -----
  if (action === 'transfer-share') {
    const url = transferLink();
    let done = false;
    if (navigator.share) {
      try {
        await navigator.share({ title: t('app.name'), text: t('transfer.shareText'), url });
        done = true;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    if (!done) done = await copyText(url);
    if (!done) window.prompt(t('transfer.manual'), url); // последний вариант: показать ссылку, чтобы скопировать руками
    const label = el.dataset.label || el.textContent;
    el.dataset.label = label;
    el.textContent = t('transfer.copied');
    setTimeout(() => { el.textContent = label; }, 2500);
  }
  if (action === 'import-apply') {
    const incoming = decodeProgress(currentRoute().param, knownForTransfer());
    if (!incoming) return;
    const merged = mergeProgress(state, incoming);
    for (const key of ['answers', 'plan', 'myCodes', 'joined', 'shared', 'withFamily', 'lang']) {
      state[key] = merged[key];
      store.set(key, merged[key]);
    }
    // ссылку с данными убираем из адресной строки и истории
    location.replace(`#/${state.plan ? 'plan' : state.answers ? 'results' : 'code'}`);
  }
  if (action === 'import-cancel') {
    e.preventDefault();
    location.replace('#/');
  }
  // ----- тест удобства (#/test) -----
  if (action === 'test-start' && state.testDraft && !state.testDraft.running) {
    saveDraft({ ...state.testDraft, running: { task: el.dataset.task, start: Date.now() } });
    render({ keepScroll: true, animate: false });
  }
  if (action === 'test-result' && state.testDraft?.running) {
    const d = state.testDraft;
    const tasks = { ...d.tasks, [d.running.task]: { result: el.dataset.r, ms: Date.now() - d.running.start } };
    saveDraft({ ...d, tasks, running: null });
    render({ keepScroll: true, animate: false });
  }
  if (action === 'test-redo' && state.testDraft) {
    const tasks = { ...state.testDraft.tasks };
    delete tasks[el.dataset.task];
    saveDraft({ ...state.testDraft, tasks, running: null });
    render({ keepScroll: true, animate: false });
  }
  if (action === 'test-next' && state.testDraft) {
    saveDraft({ ...state.testDraft, stage: 'sus' });
    render();
    window.scrollTo(0, 0);
  }
  if (action === 'test-cancel' && window.confirm(t('test.cancelAsk'))) {
    saveDraft(null);
    render();
  }
  if (action === 'test-copy' || action === 'stats-copy') {
    const text = action === 'test-copy' ? testsToTSV(state.tests, TASKS.map((x) => t(`test.short.${x}`))) : statsText(state.stats);
    const ok = await copyText(text);
    const label = el.dataset.label || el.textContent;
    el.dataset.label = label;
    el.textContent = ok ? t('action.copied') : t('test.copyFail');
    setTimeout(() => { el.textContent = label; }, 2500);
  }
  if (action === 'test-clear' && window.confirm(t('test.clearAsk', { n: state.tests.length }))) {
    state.tests = [];
    store.set('tests', state.tests);
    render({ keepScroll: true, animate: false });
  }
  if (action === 'pulse-after') {
    const value = Number(el.dataset.v);
    const { param } = currentRoute();
    state.pulse = { ...state.pulse, after: value };
    store.set('pulse', state.pulse);
    track('pulse', { step: 'after', ladder: param, text: `${state.pulse.before ?? '–'}→${value}` });
    const card = document.getElementById('pulse-after');
    if (card) card.innerHTML = `<p class="pop" role="status">${esc(t('pulse.thanks'))}</p>`;
  }
});

// Проверка кода: сначала свежая Google-таблица (если подключена и есть сеть), потом ответ
async function checkCode(code) {
  const { answersCsv } = CONFIG.sheets || {};
  if (answersCsv && navigator.onLine && !findAnswer(code, state.data.answers)) {
    paint(viewCode('checking', code));
    await refreshSheets({ force: true });
  }
  paint(viewCode(findAnswer(code, state.data.answers) || 'missing', code));
}

function saveDraft(draft) {
  state.testDraft = draft;
  store.set('testDraft', draft);
}

// Секундомер задачи теста: тикает, пока открыт #/test и задача запущена
let testTimer = 0;
function setupTestTimer() {
  clearInterval(testTimer);
  const running = state.testDraft?.running;
  if (currentRoute().page !== 'test' || !running) return;
  testTimer = setInterval(() => {
    const el = document.getElementById('timer');
    if (el) el.textContent = secs(Date.now() - running.start);
  }, 500);
}

async function readStatsFile(file) {
  if (!file) return;
  let error = '';
  try {
    const result = computeStats(await file.text());
    if (!result) error = t('stats.empty');
    else if (result.error) error = t('stats.noType');
    else state.stats = result;
  } catch {
    error = t('stats.empty');
  }
  paint(viewStats(error));
}

document.addEventListener('change', (e) => {
  if (e.target.id === 'stats-file') {
    readStatsFile(e.target.files?.[0]);
    return;
  }
  if (e.target.id === 'ex-ladder') {
    const biz = document.getElementById('ex-biz');
    if (biz) biz.hidden = e.target.value !== 'business';
    return;
  }
  if (e.target.matches('[data-action="no-track"]')) {
    state.noTrack = e.target.checked;
    store.set('noTrack', state.noTrack);
    return;
  }
  if (e.target.matches('[data-action="plan-step0"]')) {
    state.plan = { ...state.plan, step0: e.target.checked };
    store.set('plan', state.plan);
    if (e.target.checked) trackOnce(`step0:${state.plan.ladderId}`, 'step0', { ladder: state.plan.ladderId });
    render({ keepScroll: true, animate: false });
    return;
  }
  if (e.target.matches('[data-action="hero-ladder"]')) {
    state.heroLadder = e.target.value;
    render({ keepScroll: true, animate: false });
    runTweens(app);
    document.querySelector('[data-action="hero-ladder"]')?.focus({ preventScroll: true });
    return;
  }
  if (e.target.matches('[data-action="ask-ladder"]')) {
    const draft = document.getElementById('question')?.value || '';
    state.askLadder = e.target.value;
    render({ keepScroll: true, animate: false });
    const area = document.getElementById('question');
    if (area && draft) {
      area.value = draft;
      area.dispatchEvent(new Event('input', { bubbles: true }));
    }
    document.getElementById('ask-ladder')?.focus({ preventScroll: true });
    return;
  }
  if (e.target.matches('[data-action="family"]')) {
    state.withFamily = e.target.checked;
    store.set('withFamily', state.withFamily);
    // даём переключателю доехать, потом пересчитываем экран
    setTimeout(() => {
      render({ keepScroll: true });
      if (app.dataset.view === 'cities') runTweens(app);
      document.querySelector('[data-action="family"]')?.focus({ preventScroll: true });
    }, calm() ? 0 : 220);
    return;
  }
  if (e.target.closest('#quiz')) updateQuizProgress();
});

// Жюри само печатает или нажимает на экране — тур больше не листает страницы за него
document.addEventListener('pointerdown', (e) => { if (state.tour && app.contains(e.target)) pauseTour(); });

document.addEventListener('input', (e) => {
  if (state.tour) pauseTour();
  if (e.target.id === 'about') {
    clearTimeout(aboutTimer);
    aboutTimer = setTimeout(updateAbout, 150); // разбираем, когда школьник на миг остановился
    return;
  }
  if (e.target.id !== 'question') return;
  const counter = document.getElementById('q-count');
  if (counter) counter.textContent = `${e.target.value.length}/500`;
  if (e.target.value.trim().length >= 10) document.getElementById('ask-error').hidden = true;
});

document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;

  if (form.id === 'quiz') {
    const fd = new FormData(form);
    const answers = {
      grade: Number(fd.get('grade')) || null,
      interests: fd.getAll('interests'),
      value: fd.get('value') || null,
      study: fd.get('study') || 'any',
      about: String(fd.get('about') || '').trim().slice(0, 300),
    };
    const parsed = analyzeText(answers.about, state.data.dict);
    const understood = hasPositive(parsed) || parsed.unsure; // «не знаю, кем быть» — тоже ответ
    if (!answers.grade || (answers.interests.length === 0 && !understood)) {
      paint(viewQuiz(t('quiz.needAll'), answers));
      window.scrollTo(0, 0);
      return;
    }
    state.answers = answers;
    store.set('answers', answers);

    // Метрика: «до» — один раз, до того как школьник увидел лестницы
    const pulse = Number(fd.get('pulse')) || null;
    if (pulse && !state.pulse.before) {
      state.pulse = { ...state.pulse, before: pulse };
      store.set('pulse', state.pulse);
      track('pulse', { step: 'before', text: String(pulse) });
    }
    // Сколько школьников получили подбор — знаменатель метрики. Только класс и id лестниц.
    const text = answers.about ? analyzeText(answers.about, state.data.dict) : null;
    const top = matchLadders({ ...answers, text }, state.data.ladders).map((m) => m.ladder.id);
    trackOnce('match', 'match', { ladder: top.join(','), step: String(answers.grade) });

    location.hash = '#/results';
  }

  if (form.id === 'ask') {
    const text = form.question.value.trim();
    const errorEl = document.getElementById('ask-error');
    if (text.length < 10) {
      errorEl.textContent = t('action.empty');
      errorEl.hidden = true;
      void errorEl.offsetWidth; // перезапустить «встряску» при повторной ошибке
      errorEl.hidden = false;
      return;
    }
    const ladderId = form.dataset.ladder;
    const button = form.querySelector('[type="submit"]');
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = t('action.sending');
    const code = newCode();
    const status = await submit({ type: 'question', code, ladder: ladderId, step: '', text });
    trackOnce('action', 'action', { ladder: ladderId });
    state.myCodes = [...state.myCodes, { code, ladderId, date: new Date().toISOString(), status }];
    store.set('myCodes', state.myCodes);
    state.flash = { ladderId, code, status };
    render({ keepScroll: true });
    document.getElementById('action')?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
  }

  if (form.id === 'expert') {
    const fd = new FormData(form);
    const get = (k) => String(fd.get(k) || '').trim();
    const draft = {
      ladder: get('ladder'), role: get('role'), years: get('years'), salary: get('salary'),
      story: get('story'), contact: get('contact'), ready: fd.has('ready'), consent: fd.has('consent'),
      staff: get('staff'),
    };
    let error = '';
    if (draft.role.length < 2) error = t('expert.errRole');
    else if (draft.story.length < 20) error = t('expert.errStory');
    else if (!draft.consent) error = t('expert.errConsent');
    if (error) {
      paint(viewExpert(error, draft));
      window.scrollTo(0, 0);
      return;
    }
    const button = form.querySelector('[type="submit"]');
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = t('action.sending');
    // Модератор читает по-русски; язык анкеты — чтобы знать, на каком языке показывать историю
    const text = [
      ...(draft.ladder === 'business' ? [`Торговля и бизнес, сотрудников: ${draft.staff === 'solo' ? 'только я' : draft.staff || '—'}`] : []),
      `Стаж: ${draft.years || '—'}`, `${draft.ladder === 'business' ? 'Доход' : 'Зарплата'}: ${draft.salary || '—'}`,
      `Готов отвечать: ${draft.ready ? 'да' : 'нет'}`, `Контакт: ${draft.contact || '—'}`,
      `Язык: ${state.lang}`, `История: ${draft.story}`,
    ].join('; ');
    const status = await submit({ type: 'expert', code: '', ladder: draft.ladder, step: draft.role, text });
    paint(viewExpertDone(status));
    window.scrollTo(0, 0);
  }

  if (form.id === 'test-setup') {
    const fd = new FormData(form);
    const grade = Number(fd.get('grade')) || null;
    if (!grade) {
      paint(viewTest(t('test.needGrade')));
      return;
    }
    // Номер участника — следующий свободный P1, P2…, без имён
    const used = new Set([...state.tests.map((s) => s.id)]);
    let n = state.tests.length + 1;
    while (used.has(`P${n}`)) n += 1;
    saveDraft({
      id: `P${n}`, round: Number(fd.get('round')) || 1, grade,
      device: String(fd.get('device') || '').trim().slice(0, 40), lang: fd.get('lang') || state.lang,
      date: new Date().toISOString().slice(0, 10), stage: 'tasks', tasks: {}, running: null, sus: [], notes: '',
    });
    render();
    window.scrollTo(0, 0);
  }

  if (form.id === 'test-sus') {
    const fd = new FormData(form);
    const sus = Array.from({ length: 10 }, (_, i) => Number(fd.get(`s${i + 1}`)) || null);
    const notes = String(fd.get('notes') || '').trim().slice(0, 600);
    if (sus.some((x) => !x)) {
      saveDraft({ ...state.testDraft, sus, notes });
      paint(viewTest(t('test.needSus', { n: sus.filter(Boolean).length })));
      window.scrollTo(0, 0);
      return;
    }
    const { stage, running, ...session } = state.testDraft;
    state.tests = [...state.tests, { ...session, sus, notes }];
    store.set('tests', state.tests);
    saveDraft(null);
    render();
    window.scrollTo(0, 0);
  }

  if (form.id === 'code-form') {
    const input = form.code.value;
    const code = normalizeCode(input);
    if (!isValidCode(code) && code !== 'ST-DEMO') {
      paint(viewCode('invalid', input));
      return;
    }
    await checkCode(code);
  }
});

// После смены экрана: прокрутка к нужному блоку и свежие данные из Google-таблицы
function afterNavigate() {
  const target = state.scrollTarget && document.getElementById(state.scrollTarget);
  state.scrollTarget = null;
  if (target) {
    target.classList.add('in');
    target.scrollIntoView({ block: 'start' });
  } else {
    window.scrollTo(0, 0);
  }
  tourScroll();
  if (['ladder', 'ask', 'code', 'plan', ''].includes(currentRoute().page)) {
    refreshSheets().then((changed) => { if (changed) refreshLive(); });
  }
}

window.addEventListener('hashchange', () => { render(); afterNavigate(); });

function updateOnline() {
  const bar = document.getElementById('offline');
  bar.hidden = navigator.onLine;
  if (!navigator.onLine && state.i18n.ru) bar.textContent = t('footer.offline');
  if (navigator.onLine) flushOutbox().then(() => refreshSheets()).then((changed) => { if (changed) refreshLive(); });
}
window.addEventListener('online', updateOnline);
window.addEventListener('offline', updateOnline);
// вернулись в приложение — пробуем отправить то, что ждало сети
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.outbox.length) flushOutbox(); });

// ---------- Старт ----------
(async function start() {
  try {
    await load();
    render();
    updateOnline();
    afterNavigate();
  } catch (err) {
    console.error(err);
    app.innerHTML = '<p class="error">Деректер жүктелмеді / Не удалось загрузить данные. Обновите страницу.</p>';
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
