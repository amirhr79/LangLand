// زمان‌بندی FSRS با بستهٔ رسمی ts-fsrs — همان رفتار نسخهٔ اندروید.
import { fsrs, generatorParameters, createEmptyCard, Rating, State } from 'ts-fsrs';

export { Rating, State };

let scheduler = makeScheduler(0.9);

function makeScheduler(retention) {
  return fsrs(generatorParameters({
    request_retention: retention,
    enable_fuzz: false,
    enable_short_term: true,
    learning_steps: ['1m', '10m'],
    relearning_steps: ['10m'],
  }));
}

export function configure(desiredRetention) {
  scheduler = makeScheduler(desiredRetention);
}

export function newCard(now = new Date()) {
  return createEmptyCard(now);
}

export function cardOf(word) {
  if (word.lastReview == null && word.reps === 0 && word.state === State.New) {
    return createEmptyCard(new Date(word.due));
  }
  return {
    due: new Date(word.due),
    stability: word.stability ?? 0,
    difficulty: word.difficulty ?? 0,
    elapsed_days: word.elapsedDays ?? 0,
    scheduled_days: word.scheduledDays ?? 0,
    learning_steps: word.step ?? 0,
    reps: word.reps ?? 0,
    lapses: word.lapses ?? 0,
    state: word.state ?? State.New,
    last_review: word.lastReview != null ? new Date(word.lastReview) : undefined,
  };
}

export function previewIntervals(word, now = new Date()) {
  const card = cardOf(word);
  const record = scheduler.repeat(card, now);
  const out = {};
  for (const grade of [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy]) {
    out[grade] = record[grade].card.due.getTime() - now.getTime();
  }
  return out;
}

export function review(word, rating, now = new Date()) {
  const result = scheduler.next(cardOf(word), now, rating);
  const card = result.card;
  return {
    ...word,
    state: card.state,
    step: card.learning_steps,
    stability: card.stability,
    difficulty: card.difficulty,
    due: card.due.getTime(),
    lastReview: now.getTime(),
    reps: card.reps,
    lapses: card.lapses,
    elapsedDays: card.elapsed_days,
    scheduledDays: card.scheduled_days,
    _log: result.log,
  };
}

export const RATING_META = {
  [Rating.Again]: { label: 'دوباره', color: 'red', key: '1' },
  [Rating.Hard]: { label: 'سخت', color: 'amber', key: '2' },
  [Rating.Good]: { label: 'خوب', color: 'green', key: '3' },
  [Rating.Easy]: { label: 'آسان', color: 'blue', key: '4' },
};
