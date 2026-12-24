// Lógica del juego, sin interfaz ni Firebase, para poder probarla con `npm test`.

export const LEAD_MS = 4000; // tiempo para leer la pregunta antes de ver las respuestas
export const MAX_POINTS = 1000;
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I/L

export function newCode(random = Math.random) {
  return Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(random() * CODE_CHARS.length)]).join('');
}

/** De 1000 puntos (respuesta instantánea) a 500 (en el último segundo). Fallar da 0. */
export function pointsFor(correct, elapsedMs, limitMs) {
  if (!correct) return 0;
  const spent = Math.min(Math.max(elapsedMs / limitMs, 0), 1);
  return Math.round(MAX_POINTS * (1 - spent / 2));
}

/**
 * Marcador después de una pregunta. Se puede repetir para la misma pregunta sin
 * sumar dos veces, por si hay dos pantallas de organizador abiertas.
 */
export function scoreQuestion({ players, answers, scores, qKey, correct, opensAt, closesAt }) {
  const next = {};
  for (const uid of Object.keys(players || {})) {
    const prev = scores?.[uid];
    const base = !prev ? 0 : prev.qKey === qKey ? prev.total - prev.gained : prev.total;
    const answer = answers?.[uid];
    const hit = Boolean(answer) && answer.choice === correct;
    const gained = hit ? pointsFor(true, answer.at - opensAt, closesAt - opensAt) : 0;
    next[uid] = { total: base + gained, gained, hit, qKey };
  }
  return next;
}

export function countChoices(answers, optionCount) {
  const counts = Array(optionCount).fill(0);
  for (const { choice } of Object.values(answers || {})) if (choice in counts) counts[choice] += 1;
  return counts;
}

/** Clasificación de mayor a menor; los empates comparten puesto. */
export function ranking(players, scores) {
  const rows = Object.entries(players || {})
    .map(([uid, p]) => ({ uid, name: p.name, total: scores?.[uid]?.total || 0, gained: scores?.[uid]?.gained || 0 }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'es'));
  rows.forEach((row, i) => { row.place = i && rows[i - 1].total === row.total ? rows[i - 1].place : i + 1; });
  return rows;
}

export const MUSIC = ['fondo', 'propia', 'ninguna'];

/** Revisa y limpia una pregunta del panel o de un archivo. Lanza un error legible si algo falta. */
export function cleanQuestion(raw) {
  const text = String(raw?.text ?? '').trim();
  if (!text) throw new Error('Falta el texto de la pregunta.');
  const filled = (raw.options || []).map((o, i) => ({ text: String(o ?? '').trim(), right: i === Number(raw.correct) }));
  const options = filled.filter((o) => o.text);
  if (options.length < 2) throw new Error('Hacen falta al menos dos respuestas.');
  if (options.length > 4) throw new Error('Como mucho caben cuatro respuestas.');
  const correct = options.findIndex((o) => o.right);
  if (correct < 0) throw new Error('Marca cuál es la respuesta correcta.');
  const time = Math.min(Math.max(Math.round(Number(raw.time)) || 20, 5), 120);
  return { text, options: options.map((o) => o.text), correct, time, note: String(raw.note ?? '').trim(), music: MUSIC.includes(raw.music) ? raw.music : 'fondo' };
}
