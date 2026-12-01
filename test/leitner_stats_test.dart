import 'package:flutter_test/flutter_test.dart';
import 'package:langland/core/models/leitner_stats.dart';
import 'package:langland/core/models/saved_word.dart';

SavedWord _word({
  int state = 1,
  int? lastReview,
  double? stability,
  int due = 0,
}) =>
    SavedWord(
      id: 1,
      term: 'x',
      lookupKey: 'x',
      meaning: '',
      createdAt: 0,
      state: state,
      lastReview: lastReview,
      stability: stability,
      due: due,
    );

void main() {
  final now = DateTime.utc(2026, 1, 1, 12);
  final nowMs = now.millisecondsSinceEpoch;

  test('empty list', () {
    final stats = LeitnerStats.compute([], now: now);
    expect(stats.total, 0);
    expect(stats.dueCount, 0);
  });

  test('counts new, learning, review and learned cards', () {
    final words = [
      _word(lastReview: null, due: nowMs), // new
      _word(lastReview: null, due: nowMs + 1000), // new, not due
      _word(state: 1, lastReview: nowMs, due: nowMs), // learning, due
      _word(state: 3, lastReview: nowMs, due: nowMs + 5000), // relearning
      _word(state: 2, lastReview: nowMs, stability: 5, due: nowMs), // review
      _word(state: 2, lastReview: nowMs, stability: 30, due: nowMs + 99999), // learned
    ];
    final stats = LeitnerStats.compute(words, now: now);
    expect(stats.total, 6);
    expect(stats.newCount, 2);
    expect(stats.learningCount, 2);
    expect(stats.reviewCount, 2);
    expect(stats.learnedCount, 1);
    expect(stats.dueCount, 3);
  });

  test('learned requires review state and stability >= 21', () {
    expect(_word(state: 2, stability: 21, lastReview: 1).isLearned, isTrue);
    expect(_word(state: 2, stability: 20.9, lastReview: 1).isLearned, isFalse);
    expect(_word(state: 1, stability: 40, lastReview: 1).isLearned, isFalse);
  });
}
