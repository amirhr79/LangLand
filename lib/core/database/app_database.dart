import 'dart:io';

import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:sqflite/sqflite.dart';

import '../models/book.dart';
import '../models/saved_word.dart';

/// پایگاه دادهٔ اصلی برنامه (کتاب‌ها، واژه‌ها، مرورها، تنظیمات).
class AppDatabase {
  AppDatabase._(this.db);

  final Database db;

  static const int _version = 1;

  static Future<AppDatabase> open() async {
    final dir = await getApplicationDocumentsDirectory();
    final path = p.join(dir.path, 'langland.db');
    final database = await openDatabase(
      path,
      version: _version,
      onConfigure: (db) async {
        await db.execute('PRAGMA foreign_keys = ON');
      },
      onCreate: (db, version) async {
        await db.execute('''
CREATE TABLE books (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  file_path TEXT NOT NULL,
  cover_path TEXT,
  added_at INTEGER NOT NULL,
  last_read_at INTEGER,
  last_cfi TEXT,
  progress REAL NOT NULL DEFAULT 0,
  locations TEXT
)''');
        await db.execute('''
CREATE TABLE words (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id INTEGER REFERENCES books(id) ON DELETE SET NULL,
  term TEXT NOT NULL,
  lookup_key TEXT NOT NULL,
  meaning TEXT NOT NULL DEFAULT '',
  sentence TEXT NOT NULL DEFAULT '',
  cfi TEXT,
  created_at INTEGER NOT NULL,
  state INTEGER NOT NULL DEFAULT 1,
  step INTEGER,
  stability REAL,
  difficulty REAL,
  due INTEGER NOT NULL,
  last_review INTEGER,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  UNIQUE(book_id, lookup_key)
)''');
        await db.execute('''
CREATE TABLE reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  word_id INTEGER NOT NULL REFERENCES words(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL,
  reviewed_at INTEGER NOT NULL,
  state INTEGER NOT NULL,
  due INTEGER NOT NULL
)''');
        await db.execute(
            'CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
        await db.execute('CREATE INDEX idx_words_due ON words(due)');
        await db.execute('CREATE INDEX idx_words_book ON words(book_id)');
        await db.execute('CREATE INDEX idx_reviews_word ON reviews(word_id)');
      },
    );
    return AppDatabase._(database);
  }

  // ------------------------------------------------------------- books ----

  Future<List<Book>> getBooks() async {
    final rows = await db.query('books', orderBy: 'last_read_at DESC, added_at DESC');
    return rows.map(Book.fromMap).toList();
  }

  Future<int> insertBook(Book book) async {
    final map = book.toMap()..remove('id');
    return db.insert('books', map);
  }

  Future<void> updateBook(Book book) async {
    await db.update('books', book.toMap(), where: 'id = ?', whereArgs: [book.id]);
  }

  Future<void> deleteBook(int id) async {
    await db.delete('books', where: 'id = ?', whereArgs: [id]);
  }

  // ------------------------------------------------------------- words ----

  Future<List<SavedWord>> getWords() async {
    final rows = await db.query('words', orderBy: 'created_at DESC');
    return rows.map(SavedWord.fromMap).toList();
  }

  Future<List<SavedWord>> wordsForBook(int bookId) async {
    final rows = await db
        .query('words', where: 'book_id = ?', whereArgs: [bookId]);
    return rows.map(SavedWord.fromMap).toList();
  }

  Future<List<SavedWord>> wordsDue(int nowMs) async {
    final rows = await db.query(
      'words',
      where: 'due <= ?',
      whereArgs: [nowMs],
      orderBy: 'due ASC, created_at ASC',
    );
    return rows.map(SavedWord.fromMap).toList();
  }

  Future<SavedWord?> findWord(int? bookId, String lookupKey) async {
    final rows = await db.query(
      'words',
      where: bookId == null
          ? 'book_id IS NULL AND lookup_key = ?'
          : 'book_id = ? AND lookup_key = ?',
      whereArgs: bookId == null ? [lookupKey] : [bookId, lookupKey],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    return SavedWord.fromMap(rows.first);
  }

  Future<int> insertWord(SavedWord word) async {
    final map = word.toMap()..remove('id');
    return db.insert('words', map);
  }

  Future<void> updateWord(SavedWord word) async {
    await db
        .update('words', word.toMap(), where: 'id = ?', whereArgs: [word.id]);
  }

  Future<void> updateWordCard(SavedWord word) async {
    await db.update(
      'words',
      {
        'state': word.state,
        'step': word.step,
        'stability': word.stability,
        'difficulty': word.difficulty,
        'due': word.due,
        'last_review': word.lastReview,
        'reps': word.reps,
        'lapses': word.lapses,
      },
      where: 'id = ?',
      whereArgs: [word.id],
    );
  }

  Future<void> setWordDueNow(int id, int nowMs) async {
    await db.update('words', {'due': nowMs}, where: 'id = ?', whereArgs: [id]);
  }

  Future<void> deleteWord(int id) async {
    await db.delete('words', where: 'id = ?', whereArgs: [id]);
  }

  // ----------------------------------------------------------- reviews ----

  Future<void> insertReview({
    required int wordId,
    required int rating,
    required int reviewedAt,
    required int state,
    required int due,
  }) async {
    await db.insert('reviews', {
      'word_id': wordId,
      'rating': rating,
      'reviewed_at': reviewedAt,
      'state': state,
      'due': due,
    });
  }

  Future<int> reviewCount() async {
    final rows = await db.rawQuery('SELECT COUNT(*) AS c FROM reviews');
    return (rows.first['c'] as int?) ?? 0;
  }

  // ---------------------------------------------------------- settings ----

  Future<Map<String, String>> getSettings() async {
    final rows = await db.query('settings');
    return {for (final r in rows) r['key'] as String: r['value'] as String};
  }

  Future<void> setSetting(String key, String value) async {
    await db.insert(
      'settings',
      {'key': key, 'value': value},
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  // ------------------------------------------------------------ backup ----

  Future<void> close() async {
    await db.close();
  }
}

/// مسیرهای ذخیره‌سازی فایل‌های برنامه.
class AppPaths {
  static Future<Directory> booksDir() async {
    final dir = await getApplicationDocumentsDirectory();
    final d = Directory(p.join(dir.path, 'books'));
    if (!await d.exists()) await d.create(recursive: true);
    return d;
  }

  static Future<Directory> coversDir() async {
    final dir = await getApplicationDocumentsDirectory();
    final d = Directory(p.join(dir.path, 'covers'));
    if (!await d.exists()) await d.create(recursive: true);
    return d;
  }
}
