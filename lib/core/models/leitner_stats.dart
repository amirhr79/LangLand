import 'saved_word.dart';

/// آمار جعبهٔ لایتنر — محاسبهٔ خالص برای امکان تست.
class LeitnerStats {
  const LeitnerStats({
    this.total = 0,
    this.newCount = 0,
    this.learningCount = 0,
    this.reviewCount = 0,
    this.learnedCount = 0,
    this.dueCount = 0,
  });

  final int total;
  final int newCount;
  final int learningCount;
  final int reviewCount;
  final int learnedCount;
  final int dueCount;

  static const empty = LeitnerStats();

  factory LeitnerStats.compute(List<SavedWord> words, {DateTime? now}) {
    final ms = (now ?? DateTime.now().toUtc()).millisecondsSinceEpoch;
    var nw = 0, learning = 0, review = 0, learned = 0, due = 0;
    for (final w in words) {
      if (w.lastReview == null) {
        nw++;
      } else if (w.state == 2) {
        review++;
        if ((w.stability ?? 0) >= 21) learned++;
      } else {
        learning++;
      }
      if (w.due <= ms) due++;
    }
    return LeitnerStats(
      total: words.length,
      newCount: nw,
      learningCount: learning,
      reviewCount: review,
      learnedCount: learned,
      dueCount: due,
    );
  }
}
