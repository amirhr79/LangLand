import '../database/dictionary_database.dart';
import '../models/dictionary_entry.dart';
import '../utils/text_utils.dart';

/// منطق جستجوی دیکشنری: عبارت کامل، سپس واژه‌به‌واژه با ریشه‌یابی.
class DictionaryService {
  DictionaryService(this._db);

  final DictionaryDatabase _db;

  Future<DictionaryLookup> lookup(String raw) async {
    final original = raw.trim();
    final query = normalizeTerm(raw);
    if (query.isEmpty) {
      return DictionaryLookup(
          query: '', original: original, entries: const [], notFound: const []);
    }

    // ۱) خود عبارت (واژه یا اصطلاح چندکلمه‌ای)
    final exact = await _db.exact(query);
    if (exact != null) {
      return DictionaryLookup(
        query: query,
        original: original,
        entries: [DictionaryEntry(term: query, meaning: exact)],
        notFound: const [],
      );
    }

    // ۲) شکستن به واژه‌ها (عبارت‌های ناشناخته و واژه‌های خط‌تیره‌دار)
    final parts = query.split(RegExp(r'[\s\-]+')).where((w) => w.isNotEmpty);
    if (parts.length > 1) {
      final entries = <DictionaryEntry>[];
      final missing = <String>[];
      for (final w in parts) {
        final e = await _lookupWord(w);
        if (e != null) {
          entries.add(e);
        } else {
          missing.add(w);
        }
      }
      return DictionaryLookup(
          query: query, original: original, entries: entries, notFound: missing);
    }

    // ۳) تک‌واژه با ریشه‌یابی
    final e = await _lookupWord(query);
    return DictionaryLookup(
      query: query,
      original: original,
      entries: e == null ? const [] : [e],
      notFound: e == null ? [query] : const [],
    );
  }

  Future<DictionaryEntry?> _lookupWord(String word) async {
    final exact = await _db.exact(word);
    if (exact != null) return DictionaryEntry(term: word, meaning: exact);
    for (final candidate in stemCandidates(word)) {
      final meaning = await _db.exact(candidate);
      if (meaning != null) {
        return DictionaryEntry(term: candidate, meaning: meaning);
      }
    }
    return null;
  }
}
