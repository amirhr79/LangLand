import 'package:fsrs/fsrs.dart';

import '../database/app_database.dart';
import '../models/leitner_stats.dart';
import '../models/saved_word.dart';

/// زمان‌بندی مرورها با الگوریتم FSRS (نسخهٔ رسمی Dart).
class LeitnerService {
  LeitnerService(this._db);

  final AppDatabase _db;

  Scheduler _scheduler = Scheduler();
  Scheduler _previewScheduler = Scheduler(enableFuzzing: false);

  /// اعمال تنظیمات کاربر (نرخ یادآوری هدف).
  void configure({required double desiredRetention}) {
    _scheduler = Scheduler(desiredRetention: desiredRetention);
    _previewScheduler =
        Scheduler(desiredRetention: desiredRetention, enableFuzzing: false);
  }

  static Card cardOf(SavedWord w) => Card(
        cardId: w.id,
        state: State.fromValue(w.state),
        step: w.step,
        stability: w.stability,
        difficulty: w.difficulty,
        due: DateTime.fromMillisecondsSinceEpoch(w.due, isUtc: true),
        lastReview: w.lastReview == null
            ? null
            : DateTime.fromMillisecondsSinceEpoch(w.lastReview!, isUtc: true),
      );

  /// پیش‌نمایش فاصلهٔ مرور بعدی برای هر چهار پاسخ (بدون اثر روی کارت).
  Map<Rating, Duration> previewIntervals(SavedWord w) {
    final now = DateTime.now().toUtc();
    final card = cardOf(w);
    final result = <Rating, Duration>{};
    for (final rating in Rating.values) {
      final reviewed =
          _previewScheduler.reviewCard(card, rating, reviewDateTime: now);
      result[rating] = reviewed.card.due.difference(now);
    }
    return result;
  }

  /// ثبت یک مرور واقعی و به‌روزرسانی کارت در پایگاه داده.
  Future<SavedWord> review(SavedWord w, Rating rating) async {
    final now = DateTime.now().toUtc();
    final result = _scheduler.reviewCard(cardOf(w), rating, reviewDateTime: now);
    final card = result.card;
    // ساخت صریح: فیلدهای nullable کارت (مثل step) باید عیناً منتقل شوند،
    // نه با ?? مقدار قبلی (چون step پس از فارغ‌التحصیلی null می‌شود).
    final updated = SavedWord(
      id: w.id,
      bookId: w.bookId,
      term: w.term,
      lookupKey: w.lookupKey,
      meaning: w.meaning,
      sentence: w.sentence,
      cfi: w.cfi,
      createdAt: w.createdAt,
      state: card.state.value,
      step: card.step,
      stability: card.stability,
      difficulty: card.difficulty,
      due: card.due.millisecondsSinceEpoch,
      lastReview: now.millisecondsSinceEpoch,
      reps: w.reps + 1,
      lapses: w.lapses +
          ((rating == Rating.again && w.state == State.review.value) ? 1 : 0),
    );
    await _db.updateWordCard(updated);
    await _db.insertReview(
      wordId: w.id,
      rating: result.reviewLog.rating.value,
      reviewedAt: result.reviewLog.reviewDateTime.millisecondsSinceEpoch,
      state: card.state.value,
      due: card.due.millisecondsSinceEpoch,
    );
    return updated;
  }

  /// صف کارت‌های سررسیدشده (جدید + مرور).
  Future<List<SavedWord>> dueQueue() async {
    final now = DateTime.now().toUtc().millisecondsSinceEpoch;
    return _db.wordsDue(now);
  }

  LeitnerStats stats(List<SavedWord> words) => LeitnerStats.compute(words);
}
