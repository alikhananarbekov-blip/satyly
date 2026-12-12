// Ответы специалистов и встречи из Google-таблицы, опубликованной как CSV.
// Модератор вписывает ответ в таблицу и ставит «да» в колонке approved —
// школьник видит ответ по своему коду. Код сайта при этом не меняется.
//
// Лист «Ответы»:  code | approved | role_ru | role_kk | text_ru | text_kk
// Лист «Встречи»: id | ladder | date | minutes | role_ru | role_kk | url
//   date — «2026-12-13 18:00» или «13.12.2026 18:00» (время Актобе, UTC+5)
//   url  — только https://… (ссылка на встречу показывается записавшимся за час до начала)

import { normalizeCode, isValidCode } from './code.js';

// CSV по правилам RFC 4180: кавычки, запятые и переносы строк внутри ячеек
export function parseCSV(text) {
  const s = String(text ?? '').replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (s[i + 1] === '"') { field += '"'; i += 1; } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i += 1;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

// Первая строка — заголовки. Возвращает [{ code: 'ST-AB12', approved: 'да', … }]
export function toObjects(rows) {
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, String(r[i] ?? '').trim()])));
}

const YES = new Set(['да', 'yes', 'y', '1', 'true', '+', 'иә', 'ия', '✓', '✔']);
export const isApproved = (value) => YES.has(String(value ?? '').trim().toLowerCase());

// Текст на двух языках. Если казахского нет — показываем русский (и наоборот).
function both(ru, kk) {
  if (!ru && !kk) return null;
  return kk ? { ru: ru || kk, kk } : { ru };
}

const DEFAULT_ROLE = { ru: 'Специалист из Актобе', kk: 'Ақтөбелік маман' };

// Только одобренные модератором ответы с правильным кодом
export function answersFromCSV(text) {
  const out = {};
  for (const r of toObjects(parseCSV(text))) {
    const code = normalizeCode(r.code);
    const answer = both(r.text_ru, r.text_kk);
    if (!isValidCode(code) || !answer || !isApproved(r.approved)) continue;
    out[code] = { role: both(r.role_ru, r.role_kk) || DEFAULT_ROLE, text: answer };
  }
  return out;
}

const pad = (n) => String(n).padStart(2, '0');

// «2026-12-13 18:00», «2026-12-13T18:00:00», «13.12.2026 18:00:00» → ISO со смещением Актобе
export function parseDate(value) {
  const v = String(value ?? '').trim();
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}T${pad(m[4])}:${m[5]}:00+05:00`;
  m = v.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})[ ,]+(\d{1,2}):(\d{2})/);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}T${pad(m[4])}:${m[5]}:00+05:00`;
  return null;
}

// Встречи с понятной датой и существующей лестницей. Ссылка — только https.
export function meetingsFromCSV(text, ladderIds = null) {
  const out = [];
  for (const r of toObjects(parseCSV(text))) {
    const date = parseDate(r.date);
    if (!r.id || !date || (ladderIds && !ladderIds.includes(r.ladder))) continue;
    out.push({
      id: r.id,
      ladderId: r.ladder,
      date,
      minutes: Math.min(180, Math.max(5, Number(r.minutes) || 20)),
      role: both(r.role_ru, r.role_kk) || DEFAULT_ROLE,
      url: /^https:\/\/\S+$/i.test(r.url) ? r.url : '',
    });
  }
  return out;
}

// Таблица дополняет файлы сайта: запись из таблицы с тем же id/кодом главнее
export function mergeMeetings(local, fromSheet) {
  const ids = new Set(fromSheet.map((m) => m.id));
  return [...local.filter((m) => !ids.has(m.id)), ...fromSheet];
}
