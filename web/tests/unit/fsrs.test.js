import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configure, newCard, cardOf, previewIntervals, review, Rating, State } from '../../src/lib/fsrs.js';

configure(0.9);
const NOW = new Date('2026-01-01T12:00:00Z');

function wordFromCard(card, extra = {}) {
  return {
    id: 1, bookId: 0, term: 'x', lookupKey: 'x', meaning: '', sentence: '', cfi: null,
    createdAt: NOW.getTime(), state: card.state, step: card.learning_steps,
    stability: card.stability, difficulty: card.difficulty, due: card.due.getTime(),
    lastReview: card.last_review ? card.last_review.getTime() : null,
    reps: card.reps, lapses: card.lapses, elapsedDays: card.elapsed_days, scheduledDays: card.scheduled_days,
    ...extra,
  };
}

test('new card: again < good < easy intervals', () => {
  const word = wordFromCard(newCard(NOW));
  const p = previewIntervals(word, NOW);
  assert.ok(p[Rating.Again] > 0);
  assert.ok(p[Rating.Good] > p[Rating.Again]);
  assert.ok(p[Rating.Easy] > p[Rating.Good]);
});

test('learning card graduates to review after good steps', () => {
  let word = wordFromCard(newCard(NOW));
  const r1 = review(word, Rating.Good, NOW);
  assert.equal(r1.state, State.Learning);
  const r2 = review(r1, Rating.Good, new Date(r1.due));
  assert.equal(r2.state, State.Review);
  assert.ok(r2.stability > 0);
  assert.ok(r2.due > r1.due);
});

test('again on review card moves to relearning', () => {
  let word = wordFromCard(newCard(NOW));
  word = review(word, Rating.Good, NOW);
  word = review(word, Rating.Good, new Date(word.due));
  assert.equal(word.state, State.Review);
  const forgot = review(word, Rating.Again, new Date(word.due));
  assert.equal(forgot.state, State.Relearning);
  assert.ok(forgot.lapses >= 1);
});

test('cardOf roundtrip preserves fields', () => {
  const card = newCard(NOW);
  const word = wordFromCard(card, { reps: 3, lapses: 1, stability: 5.2, difficulty: 4.1, state: State.Review, lastReview: NOW.getTime() });
  const restored = cardOf(word);
  assert.equal(restored.state, State.Review);
  assert.equal(restored.stability, 5.2);
  assert.equal(restored.reps, 3);
  assert.equal(restored.due.getTime(), card.due.getTime());
});
