// Анонимный код вопроса: вместо имени и телефона школьник получает код
// и по нему смотрит ответ наставника. Без похожих символов (0/O, 1/I).

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateCode(random = Math.random) {
  let code = '';
  for (let i = 0; i < 4; i += 1) {
    code += ALPHABET[Math.floor(random() * ALPHABET.length)];
  }
  return `ST-${code}`;
}

export function normalizeCode(input) {
  const clean = String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const body = clean.startsWith('ST') ? clean.slice(2) : clean;
  return `ST-${body}`;
}

export function isValidCode(code) {
  return /^ST-[A-HJ-NP-Z2-9]{4}$/.test(code);
}

export function findAnswer(input, answers) {
  const code = normalizeCode(input);
  return answers[code] || null;
}
