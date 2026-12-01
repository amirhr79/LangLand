import 'dart:convert';

import '../database/app_database.dart';
import '../models/saved_word.dart';
import '../utils/text_utils.dart';

/// پشتیبان‌گیری واژه‌ها به‌صورت JSON (خروجی گرفتن و بازیابی).
class BackupService {
  BackupService(this._db);

  final AppDatabase _db;

  Future<String> exportJson() async {
    final words = await _db.getWords();
    final books = await _db.getBooks();
    final titles = {for (final b in books) b.id: b.title};
    final data = {
      'app': 'langland',
      'version': 1,
      'exportedAt': DateTime.now().toUtc().toIso8601String(),
      'words': [
        for (final w in words)
          {
            'term': w.term,
            'meaning': w.meaning,
            'sentence': w.sentence,
            'bookTitle': w.bookId == null ? null : titles[w.bookId],
            'createdAt': w.createdAt,
            'card': {
              'state': w.state,
              'step': w.step,
              'stability': w.stability,
              'difficulty': w.difficulty,
              'due': w.due,
              'lastReview': w.lastReview,
              'reps': w.reps,
              'lapses': w.lapses,
            },
          },
      ],
    };
    return const JsonEncoder.withIndent('  ').convert(data);
  }

  /// بازیابی واژه‌ها؛ موارد تکراری نادیده گرفته می‌شوند تا پیشرفت مرور حفظ شود.
  /// خروجی: تعداد واژه‌های تازه اضافه‌شده.
  Future<int> importJson(String jsonStr) async {
    final dynamic data = jsonDecode(jsonStr);
    if (data is! Map || data['app'] != 'langland') {
      throw const FormatException('فایل پشتیبان معتبر نیست (مربوط به زبان‌لند نیست).');
    }
    final books = await _db.getBooks();
    final wordsJson = data['words'];
    if (wordsJson is! List) {
      throw const FormatException('فایل پشتیبان معتبر نیست.');
    }
    var count = 0;
    for (final item in wordsJson) {
      if (item is! Map) continue;
      final term = (item['term'] as String?)?.trim() ?? '';
      if (term.isEmpty) continue;
      final key = normalizeTerm(term);
      int? bookId;
      final bookTitle = item['bookTitle'] as String?;
      if (bookTitle != null) {
        for (final b in books) {
          if (b.title == bookTitle) {
            bookId = b.id;
            break;
          }
        }
      }
      final existing = await _db.findWord(bookId, key);
      if (existing != null) continue;

      final card = (item['card'] as Map?) ?? const {};
      final createdAt = (item['createdAt'] as num?)?.toInt() ??
          DateTime.now().toUtc().millisecondsSinceEpoch;
      final due = (card['due'] as num?)?.toInt() ?? createdAt;
      final word = SavedWord(
        id: 0,
        bookId: bookId,
        term: term,
        lookupKey: key,
        meaning: (item['meaning'] as String?) ?? '',
        sentence: (item['sentence'] as String?) ?? '',
        createdAt: createdAt,
        state: (card['state'] as num?)?.toInt() ?? 1,
        step: (card['step'] as num?)?.toInt(),
        stability: (card['stability'] as num?)?.toDouble(),
        difficulty: (card['difficulty'] as num?)?.toDouble(),
        due: due,
        lastReview: (card['lastReview'] as num?)?.toInt(),
        reps: (card['reps'] as num?)?.toInt() ?? 0,
        lapses: (card['lapses'] as num?)?.toInt() ?? 0,
      );
      await _db.insertWord(word);
      count++;
    }
    return count;
  }
}
