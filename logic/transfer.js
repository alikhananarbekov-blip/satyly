// Перенос прогресса на другой телефон — без аккаунта и сервера.
// Прогресс (анкета, «Мой план», коды вопросов, записи на встречи) упаковывается в ссылку:
// JSON → UTF-8 → base64url. На другом телефоне ссылка открывает экран «Перенести сюда?»,
// и только после нажатия данные сохраняются. Всё, что пришло по ссылке, проверяется:
// чужая или испорченная ссылка не может подложить лишнее.

import { isValidCode } from './code.js';

export const TRANSFER_VERSION = 1;
const MAX_ITEMS = 50;

function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(data) {
  const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

// state = { answers, plan, myCodes, joined, shared, withFamily, lang }
export function encodeProgress(state) {
  const pack = {
    v: TRANSFER_VERSION,
    a: state.answers || null,
    p: state.plan || null,
    c: (state.myCodes || []).map(({ code, ladderId, date }) => ({ code, ladderId, date })),
    j: state.joined || [],
    s: state.shared || [],
    f: Boolean(state.withFamily),
    l: state.lang,
  };
  return toBase64Url(JSON.stringify(pack));
}

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const isDate = (v) => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));

// known = { ladderIds, meetingIds, interests, values, study } — что вообще бывает на сайте
// Возвращает чистый прогресс или null, если ссылка испорчена.
export function decodeProgress(data, known) {
  let pack;
  try {
    if (typeof data !== 'string' || data.length > 8000 || !/^[A-Za-z0-9_-]+$/.test(data)) return null;
    pack = JSON.parse(fromBase64Url(data));
  } catch {
    return null;
  }
  if (!pack || typeof pack !== 'object' || pack.v !== TRANSFER_VERSION) return null;

  const ladders = new Set(known.ladderIds);
  const list = (v) => (Array.isArray(v) ? v.slice(0, MAX_ITEMS) : []);

  let answers = null;
  const a = pack.a;
  if (a && typeof a === 'object' && [7, 8, 9, 10, 11].includes(a.grade)) {
    answers = {
      grade: a.grade,
      interests: [...new Set(list(a.interests).filter((x) => known.interests.includes(x)))],
      value: known.values.includes(a.value) ? a.value : null,
      study: known.study.includes(a.study) ? a.study : 'any',
      about: str(a.about, 300),
    };
  }

  const plan = pack.p && ladders.has(pack.p.ladderId) ? { ladderId: pack.p.ladderId, step0: Boolean(pack.p.step0) } : null;

  const seen = new Set();
  const myCodes = list(pack.c)
    .filter((c) => c && (isValidCode(c.code) || c.code === 'ST-DEMO') && ladders.has(c.ladderId) && !seen.has(c.code) && seen.add(c.code))
    .map((c) => ({ code: c.code, ladderId: c.ladderId, date: isDate(c.date) ? c.date : null }));

  const meetings = new Set(known.meetingIds);
  const joined = [...new Set(list(pack.j).filter((id) => typeof id === 'string' && id.length <= 60 && (meetings.size === 0 || meetings.has(id))))];
  const shared = [...new Set(list(pack.s).filter((id) => ladders.has(id)))];

  return {
    answers, plan, myCodes, joined, shared,
    withFamily: Boolean(pack.f),
    lang: pack.l === 'kk' || pack.l === 'ru' ? pack.l : null,
  };
}

// Соединяем с тем, что уже есть на телефоне: ничего не теряем.
// Анкету и план берём из ссылки (человек переносит именно их), коды и записи объединяем.
// Статус кода «отправлен» на новом телефоне не известен — коды переносятся как «ждём ответа».
export function mergeProgress(current, incoming) {
  const codes = new Map((current.myCodes || []).map((c) => [c.code, c]));
  for (const c of incoming.myCodes) if (!codes.has(c.code)) codes.set(c.code, { ...c, status: 'sent' });
  return {
    answers: incoming.answers || current.answers || null,
    plan: incoming.plan || current.plan || null,
    myCodes: [...codes.values()],
    joined: [...new Set([...(current.joined || []), ...incoming.joined])],
    shared: [...new Set([...(current.shared || []), ...incoming.shared])],
    withFamily: incoming.withFamily,
    lang: incoming.lang || current.lang,
  };
}
