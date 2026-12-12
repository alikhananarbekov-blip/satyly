// Очередь отправки: если интернета нет, вопрос не теряется —
// он лежит на телефоне и уходит сам, когда появится сеть.
// Анонимная статистика идёт через ту же очередь, но при переполнении
// первой выбрасывается она, а не вопросы школьников.

export const OUTBOX_LIMIT = 60;

export function enqueue(queue, payload, now = Date.now(), random = Math.random) {
  const item = { id: `${now.toString(36)}-${Math.floor(random() * 1e6).toString(36)}`, at: now, payload };
  const next = [...queue, item];
  while (next.length > OUTBOX_LIMIT) {
    const i = next.findIndex((x) => x.payload.type !== 'question');
    next.splice(i === -1 ? 0 : i, 1);
  }
  return next;
}

// send(payload) — отправляет одну запись; ошибка = сети нет.
// Идём по порядку и на первой ошибке останавливаемся: остальное отправим позже.
export async function flush(queue, send) {
  const sent = [];
  for (const item of queue) {
    try {
      await send(item.payload);
    } catch {
      break;
    }
    sent.push(item);
  }
  return { sent, left: queue.slice(sent.length) };
}
