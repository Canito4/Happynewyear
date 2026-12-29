// Acciones del organizador. Las respuestas correctas viven en `runs`, que los
// invitados no pueden leer, y solo pasan a `games` cuando se acaba el tiempo.
import { erase, patch, read, serverNow, serverTimestamp, write } from './firebase.js';
import { LEAD_MS, countChoices, newCode, scoreQuestion } from './game.js';

export async function loadQuestions() {
  const all = (await read('quiz/questions')) || {};
  return Object.entries(all).map(([id, q]) => ({ id, ...q })).sort((a, b) => a.order - b.order);
}

export async function loadSets() {
  const all = (await read('quiz/sets')) || {};
  return Object.entries(all).map(([id, set]) => ({ id, ...set })).sort((a, b) => a.order - b.order);
}

/** Abre una partida para jugar con las preguntas de una de las preparadas. */
export async function createGame(setId) {
  const questions = (await loadQuestions()).filter((q) => q.set === setId);
  if (!questions.length) throw new Error('Añade al menos una pregunta antes de empezar.');
  const code = newCode();
  const old = await read('current');
  await patch({
    ...(old && { [`games/${old}`]: null, [`runs/${old}`]: null }),
    [`runs/${code}`]: { questions, createdAt: serverTimestamp() },
    [`games/${code}/state`]: { phase: 'lobby', total: questions.length },
    current: code,
  });
  return code;
}

/** Entradilla con el rótulo y las fotos de `quiz/credits`, antes de la primera pregunta. */
export const playCredits = (code, total) => write(`games/${code}/state`, { phase: 'credits', total, startsAt: serverNow() });

export async function endCredits(code, questions) {
  if ((await read(`games/${code}/state/phase`)) === 'credits') await askQuestion(code, questions, 0); // si no, otra pantalla ya lo hizo
}

export async function askQuestion(code, questions, index) {
  const q = questions[index];
  const qKey = `q${index}`;
  const photo = q.hasPhoto ? await read(`quiz/photos/${q.id}`) : null;
  if (photo) await write(`games/${code}/media/${qKey}`, photo);
  const opensAt = serverNow() + LEAD_MS;
  await write(`games/${code}/state`, {
    phase: 'question', index, total: questions.length, qKey, text: q.text, options: q.options,
    hasPhoto: Boolean(photo), opensAt, closesAt: opensAt + q.time * 1000,
  });
}

export async function revealAnswer(code, questions, state) {
  const [game, latest] = await Promise.all([readGame(code, state.qKey), read(`games/${code}/state`)]);
  if (latest?.phase !== 'question' || latest.qKey !== state.qKey) return; // otra pantalla ya lo hizo
  const q = questions[state.index];
  await patch({
    [`games/${code}/scores`]: scoreQuestion({ ...game, qKey: state.qKey, correct: q.correct, opensAt: state.opensAt, closesAt: state.closesAt }),
    [`games/${code}/state`]: {
      ...state, phase: 'reveal', correct: q.correct, note: q.note || '', counts: countChoices(game.answers, q.options.length),
    },
  });
}

async function readGame(code, qKey) {
  const [players, answers, scores] = await Promise.all([
    read(`games/${code}/players`), read(`games/${code}/answers/${qKey}`), read(`games/${code}/scores`),
  ]);
  return { players, answers, scores };
}

export const showRanking = (code) => write(`games/${code}/state/phase`, 'ranking');
export const finish = (code) => write(`games/${code}/state/phase`, 'final');
export const removePlayer = (code, uid) => erase(`games/${code}/players/${uid}`);
