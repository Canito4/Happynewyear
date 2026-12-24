import test from 'node:test';
import assert from 'node:assert/strict';
import { pointsFor, scoreQuestion, countChoices, ranking, cleanQuestion, newCode } from '../src/game.js';
import { sampleQuestions } from '../src/sample-questions.js';

test('cuanto antes aciertas, más puntos', () => {
  assert.equal(pointsFor(true, 0, 20000), 1000);
  assert.equal(pointsFor(true, 10000, 20000), 750);
  assert.equal(pointsFor(true, 20000, 20000), 500);
  assert.equal(pointsFor(true, -300, 20000), 1000);
  assert.equal(pointsFor(true, 20500, 20000), 500);
  assert.equal(pointsFor(false, 0, 20000), 0);
});

test('puntuar dos veces la misma pregunta no suma doble', () => {
  const round = {
    players: { a: { name: 'Ana' }, b: { name: 'Beto' }, c: { name: 'Cris' } },
    answers: { a: { choice: 1, at: 1000 }, b: { choice: 0, at: 1000 } },
    scores: { a: { total: 600, gained: 600, qKey: 'q0' } },
    qKey: 'q1', correct: 1, opensAt: 1000, closesAt: 11000,
  };
  const once = scoreQuestion(round);
  assert.deepEqual(once.a, { total: 1600, gained: 1000, hit: true, qKey: 'q1' });
  assert.equal(once.b.total, 0);
  assert.equal(once.c.hit, false);
  assert.deepEqual(scoreQuestion({ ...round, scores: once }), once);
});

test('recuento de respuestas', () => {
  assert.deepEqual(countChoices({ a: { choice: 0 }, b: { choice: 2 }, c: { choice: 2 }, d: { choice: 3 } }, 3), [1, 0, 2]);
  assert.deepEqual(countChoices(null, 2), [0, 0]);
});

test('los empates comparten puesto', () => {
  const rows = ranking({ a: { name: 'Zoe' }, b: { name: 'Ana' }, c: { name: 'Leo' } }, { a: { total: 900 }, b: { total: 900 } });
  assert.deepEqual(rows.map((r) => [r.name, r.place]), [['Ana', 1], ['Zoe', 1], ['Leo', 3]]);
});

test('al quitar respuestas vacías se conserva la correcta', () => {
  const q = cleanQuestion({ text: ' Hola ', options: ['', 'uno', '', 'dos'], correct: 3 });
  assert.deepEqual(q, { text: 'Hola', options: ['uno', 'dos'], correct: 1, time: 20, note: '', music: 'fondo' });
  assert.equal(cleanQuestion({ text: 'x', options: ['a', 'b'], correct: 0, music: 'ninguna' }).music, 'ninguna');
  assert.throws(() => cleanQuestion({ text: 'x', options: ['a', 'b', ''], correct: 2 }), /correcta/);
  assert.throws(() => cleanQuestion({ text: 'x', options: ['a'], correct: 0 }), /dos respuestas/);
  assert.throws(() => cleanQuestion({ options: ['a', 'b'], correct: 0 }), /texto/);
});

test('las preguntas de prueba son válidas y los códigos, legibles', () => {
  sampleQuestions.forEach(cleanQuestion);
  assert.match(newCode(), /^[A-HJKMNP-Z2-9]{5}$/);
});
