import 'package:flutter_test/flutter_test.dart';
import 'package:fsrs/fsrs.dart';
import 'package:langland/core/models/saved_word.dart';
import 'package:langland/core/services/leitner_service.dart';

/// تست یکپارچگی با بستهٔ fsrs — همان الگویی که در برنامه استفاده می‌شود.
void main() {
  test('new card: again < good < easy intervals', () {
    final scheduler = Scheduler(enableFuzzing: false);
    final now = DateTime.utc(2026, 1, 1, 12);
    final card = Card(cardId: 1, due: now);

    final again = scheduler.reviewCard(card, Rating.again, reviewDateTime: now);
    final good = scheduler.reviewCard(card, Rating.good, reviewDateTime: now);
    final easy = scheduler.reviewCard(card, Rating.easy, reviewDateTime: now);

    expect(again.card.due.isAfter(now), isTrue);
    expect(good.card.due.isAfter(again.card.due), isTrue);
    expect(easy.card.due.isAfter(good.card.due), isTrue);
  });

  test('learning card graduates to review after good steps', () {
    final scheduler = Scheduler(enableFuzzing: false);
    var now = DateTime.utc(2026, 1, 1, 12);
    final card = Card(cardId: 1, due: now);

    final r1 = scheduler.reviewCard(card, Rating.good, reviewDateTime: now);
    expect(r1.card.state, State.learning);

    now = r1.card.due;
    final r2 = scheduler.reviewCard(r1.card, Rating.good, reviewDateTime: now);
    expect(r2.card.state, State.review);
    expect(r2.card.stability, isNotNull);
    expect(r2.card.difficulty, isNotNull);
    expect(r2.card.due.isAfter(now), isTrue);
  });

  test('again on a review card moves it to relearning', () {
    final scheduler = Scheduler(enableFuzzing: false);
    var now = DateTime.utc(2026, 1, 1, 12);
    var card = Card(cardId: 1, due: now);
    card = scheduler.reviewCard(card, Rating.good, reviewDateTime: now).card;
    now = card.due;
    card = scheduler.reviewCard(card, Rating.good, reviewDateTime: now).card;
    expect(card.state, State.review);

    now = card.due;
    final forgot = scheduler.reviewCard(card, Rating.again, reviewDateTime: now);
    expect(forgot.card.state, State.relearning);
    expect(forgot.card.due.isAfter(now), isTrue);
  });

  test('card map serialization roundtrip', () {
    final card = Card(
      cardId: 42,
      state: State.review,
      stability: 5.2,
      difficulty: 4.1,
      due: DateTime.utc(2026, 1, 2),
      lastReview: DateTime.utc(2026, 1, 1),
    );
    final restored = Card.fromMap(card.toMap());
    expect(restored, card);
  });

  test('SavedWord → Card mapping keeps all FSRS fields', () {
    final word = SavedWord(
      id: 7,
      term: 'bring',
      lookupKey: 'bring',
      meaning: 'آوردن',
      createdAt: DateTime.utc(2026, 1, 1).millisecondsSinceEpoch,
      state: 2,
      stability: 3.5,
      difficulty: 5.0,
      due: DateTime.utc(2026, 1, 4).millisecondsSinceEpoch,
      lastReview: DateTime.utc(2026, 1, 1).millisecondsSinceEpoch,
      reps: 3,
      lapses: 1,
    );
    final card = LeitnerService.cardOf(word);
    expect(card.cardId, 7);
    expect(card.state, State.review);
    expect(card.stability, 3.5);
    expect(card.difficulty, 5.0);
    expect(card.due, DateTime.utc(2026, 1, 4));
    expect(card.lastReview, DateTime.utc(2026, 1, 1));
  });

  test('preview intervals are positive for every rating', () {
    final scheduler = Scheduler(enableFuzzing: false);
    final now = DateTime.now().toUtc();
    final card = Card(cardId: 1, due: now);
    for (final rating in Rating.values) {
      final result = scheduler.reviewCard(card, rating, reviewDateTime: now);
      expect(result.card.due.difference(now).inSeconds, greaterThan(0));
      expect(result.reviewLog.rating, rating);
    }
  });
}
