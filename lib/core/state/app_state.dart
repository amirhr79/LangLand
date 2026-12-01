import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:fsrs/fsrs.dart' show Rating;

import '../database/app_database.dart';
import '../database/dictionary_database.dart';
import '../models/book.dart';
import '../models/leitner_stats.dart';
import '../models/saved_word.dart';
import '../services/backup_service.dart';
import '../services/book_service.dart';
import '../services/dictionary_service.dart';
import '../services/leitner_service.dart';
import '../services/tts_service.dart';
import '../utils/text_utils.dart';
import 'app_settings.dart';

/// وضعیت سراسری برنامه: کتاب‌ها، واژه‌ها، آمار و تنظیمات.
class AppState extends ChangeNotifier {
  AppState._({
    required this.db,
    required this.dictionary,
    required this.leitner,
    required this.tts,
    required this.bookService,
    required this.backup,
  });

  final AppDatabase db;
  final DictionaryService dictionary;
  final LeitnerService leitner;
  final TtsService tts;
  final BookService bookService;
  final BackupService backup;

  AppSettings settings = AppSettings.defaults;
  List<Book> books = [];
  List<SavedWord> words = [];
  LeitnerStats stats = LeitnerStats.empty;
  bool ready = false;

  static Future<AppState> create() async {
    final db = await AppDatabase.open();
    final dictDb = await DictionaryDatabase.open();
    final state = AppState._(
      db: db,
      dictionary: DictionaryService(dictDb),
      leitner: LeitnerService(db),
      tts: TtsService(),
      bookService: BookService(db),
      backup: BackupService(db),
    );
    await state._load();
    return state;
  }

  Future<void> _load() async {
    settings = AppSettings.fromMap(await db.getSettings());
    leitner.configure(desiredRetention: settings.desiredRetention);
    tts.enabled = settings.ttsEnabled;
    tts.rate = settings.speechRate;
    await tts.init();
    await refreshBooks();
    await refreshWords();
    ready = true;
    notifyListeners();
  }

  // ------------------------------------------------------------ books ----

  Future<void> refreshBooks() async {
    books = await db.getBooks();
    notifyListeners();
  }

  Future<Book> importBook(File file) async {
    final book = await bookService.importEpub(file);
    books = await db.getBooks();
    notifyListeners();
    return book;
  }

  Future<void> deleteBook(Book book) async {
    await db.deleteBook(book.id);
    await bookService.deleteBookFiles(book);
    books = await db.getBooks();
    await refreshWords();
    notifyListeners();
  }

  Future<void> updateBookProgress(int bookId,
      {required String cfi, required double progress}) async {
    final i = books.indexWhere((b) => b.id == bookId);
    if (i < 0) return;
    final updated = books[i].copyWith(
      lastCfi: cfi,
      progress: progress,
      lastReadAt: DateTime.now().millisecondsSinceEpoch,
    );
    books[i] = updated;
    await db.updateBook(updated);
    notifyListeners();
  }

  Future<void> saveBookLocations(int bookId, String locations) async {
    final i = books.indexWhere((b) => b.id == bookId);
    if (i < 0) return;
    final updated = books[i].copyWith(locations: locations);
    books[i] = updated;
    await db.updateBook(updated);
  }

  Book? bookById(int? id) {
    if (id == null) return null;
    for (final b in books) {
      if (b.id == id) return b;
    }
    return null;
  }

  // ------------------------------------------------------------ words ----

  Future<void> refreshWords() async {
    words = await db.getWords();
    stats = LeitnerStats.compute(words);
    notifyListeners();
  }

  List<SavedWord> wordsForBook(int bookId) =>
      words.where((w) => w.bookId == bookId).toList();

  SavedWord? findWord(int? bookId, String lookupKey) {
    for (final w in words) {
      if (w.bookId == bookId && w.lookupKey == lookupKey) return w;
    }
    return null;
  }

  Future<SavedWord> addWord({
    int? bookId,
    required String term,
    required String meaning,
    String sentence = '',
    String? cfi,
  }) async {
    final key = normalizeTerm(term);
    final existing = await db.findWord(bookId, key);
    if (existing != null) return existing;
    final now = DateTime.now().toUtc().millisecondsSinceEpoch;
    final word = SavedWord(
      id: 0,
      bookId: bookId,
      term: term.trim(),
      lookupKey: key,
      meaning: meaning,
      sentence: sentence,
      cfi: cfi,
      createdAt: now,
      state: 1,
      step: 0,
      due: now,
    );
    final id = await db.insertWord(word);
    final saved = word.copyWith(id: id);
    words.insert(0, saved);
    stats = LeitnerStats.compute(words);
    notifyListeners();
    return saved;
  }

  Future<void> updateWord(SavedWord word) async {
    await db.updateWord(word);
    final i = words.indexWhere((w) => w.id == word.id);
    if (i >= 0) words[i] = word;
    stats = LeitnerStats.compute(words);
    notifyListeners();
  }

  Future<void> deleteWord(int id) async {
    await db.deleteWord(id);
    words.removeWhere((w) => w.id == id);
    stats = LeitnerStats.compute(words);
    notifyListeners();
  }

  Future<SavedWord> reviewWord(SavedWord word, Rating rating) async {
    final updated = await leitner.review(word, rating);
    final i = words.indexWhere((w) => w.id == word.id);
    if (i >= 0) words[i] = updated;
    stats = LeitnerStats.compute(words);
    notifyListeners();
    return updated;
  }

  Future<void> setWordDueNow(int id) async {
    final now = DateTime.now().toUtc().millisecondsSinceEpoch;
    await db.setWordDueNow(id, now);
    final i = words.indexWhere((w) => w.id == id);
    if (i >= 0) {
      words[i] = words[i].copyWith(due: now);
    }
    stats = LeitnerStats.compute(words);
    notifyListeners();
  }

  // --------------------------------------------------------- settings ----

  Future<void> setSetting(String key, Object value) async {
    await db.setSetting(key, value.toString());
    settings = AppSettings.fromMap(await db.getSettings());
    leitner.configure(desiredRetention: settings.desiredRetention);
    tts.enabled = settings.ttsEnabled;
    await tts.setRate(settings.speechRate);
    notifyListeners();
  }
}
