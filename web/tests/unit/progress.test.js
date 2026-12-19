import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeProgress, nextStepFor, startOfDay, isLearned, LEARNED_STABILITY } from '../../src/lib/progress.js';
import { onboardingPlan, onboardingProgress, INTRO_STEPS, PRACTICE_STEPS } from '../../src/lib/onboarding.js';
import { faDigits } from '../../src/lib/text.js';
import { State } from '../../src/lib/fsrs.js';

const NOW = new Date('2026-06-15T12:00:00').getTime(); // نیمروز به وقت محلی

function word(over = {}) {
  return {
    id: 1, term: 'x', state: State.Review, stability: LEARNED_STABILITY, due: NOW - 1000,
    lastReview: NOW - 1000, reps: 3, lapses: 0, ...over,
  };
}

test('startOfDay returns local midnight', () => {
  const s = startOfDay(NOW);
  assert.ok(s <= NOW);
  assert.ok(NOW - s < 24 * 3600 * 1000);
  assert.equal(new Date(s).getHours(), 0);
});

test('isLearned requires review state and enough stability', () => {
  assert.ok(isLearned(word()));
  assert.ok(!isLearned(word({ stability: LEARNED_STABILITY - 1 })));
  assert.ok(!isLearned(word({ state: State.Learning })));
});

test('computeProgress counts learned words, reviews today and reading percent', () => {
  const words = [
    word({ id: 1 }),
    word({ id: 2, stability: 30 }),
    word({ id: 3, state: State.Learning, stability: 5, due: NOW + 60_000 }), // سررسید آینده
  ];
  const reviews = [
    { reviewedAt: NOW - 3600_000 },              // امروز
    { reviewedAt: startOfDay(NOW) - 1000 },      // دیروز
    { reviewedAt: NOW },                          // امروز
  ];
  const books = [
    { progress: 0.5 },
    { progress: 1 },
    { progress: 0 },
  ];
  const p = computeProgress({ words, reviews, books, now: NOW });
  assert.equal(p.totalWords, 3);
  assert.equal(p.learnedCount, 2);
  assert.equal(p.dueCount, 2);
  assert.equal(p.reviewsToday, 2);
  assert.equal(p.booksStarted, 2);
  assert.equal(p.booksFinished, 1);
  assert.equal(p.readingPercent, 50);
});

test('computeProgress with nothing yet points to adding a book', () => {
  const p = computeProgress({ now: NOW });
  assert.equal(p.learnedCount, 0);
  assert.equal(p.reviewsToday, 0);
  assert.equal(p.readingPercent, 0);
  assert.equal(p.nextStep.key, 'add-book');
});

test('next step priority: setup → review due → read → done', () => {
  assert.equal(nextStepFor({}).key, 'add-book');
  assert.equal(nextStepFor({ bookCount: 1 }).key, 'save-word');
  assert.equal(nextStepFor({ bookCount: 1, wordCount: 2, dueCount: 3 }).key, 'review');
  assert.match(nextStepFor({ bookCount: 1, wordCount: 2, dueCount: 3 }).text, /۳ کارت/);
  assert.equal(nextStepFor({ bookCount: 1, wordCount: 2 }).key, 'read');
  assert.equal(nextStepFor({ bookCount: 1, wordCount: 2, reviewsToday: 4 }).key, 'all-done');
});

test('onboarding plan walks every main page and ends with the real practice path', () => {
  const plan = onboardingPlan();
  assert.equal(plan.length, INTRO_STEPS.length + PRACTICE_STEPS.length + 2);
  assert.equal(plan[0].id, 'library');
  assert.equal(plan.filter((step) => step.kind === 'intro').length, INTRO_STEPS.length);
  assert.equal(plan.filter((step) => step.kind === 'practice').length, PRACTICE_STEPS.length);
  assert.deepEqual(
    plan.filter((step) => step.kind === 'intro').map((step) => step.route),
    ['#/library', '#/online', '#/reader', '#/leitner', '#/dictionary', '#/settings'],
  );
  assert.deepEqual(
    PRACTICE_STEPS.map((step) => step.signal),
    ['book-opened', 'word-saved', 'reviewed'],
  );
  assert.deepEqual(
    PRACTICE_STEPS.map((step) => step.route),
    ['#/reader', '#/reader', '#/leitner'],
  );
});

test('onboarding progress labels name the section and the step', () => {
  const plan = onboardingPlan();
  assert.equal(onboardingProgress(plan, 0), `معرفی ۱ از ${faDigits(INTRO_STEPS.length)}`);
  assert.equal(onboardingProgress(plan, INTRO_STEPS.length), 'تمرین');
  assert.equal(onboardingProgress(plan, INTRO_STEPS.length + 1), `تمرین ۱ از ${faDigits(PRACTICE_STEPS.length)}`);
  assert.equal(onboardingProgress(plan, plan.length - 1), 'پایان');
});
