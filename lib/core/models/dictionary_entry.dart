/// نتیجهٔ جستجو در دیکشنری آفلاین.
class DictionaryEntry {
  const DictionaryEntry({required this.term, required this.meaning});

  final String term;
  final String meaning;

  /// معنی‌ها جداگانه (با ویرگول فارسی از هم جدا شده‌اند).
  List<String> get meaningLines => meaning
      .split('،')
      .map((e) => e.trim())
      .where((e) => e.isNotEmpty)
      .toList();
}

class DictionaryLookup {
  const DictionaryLookup({
    required this.query,
    required this.original,
    required this.entries,
    required this.notFound,
  });

  /// عبارت نرمال‌شدهٔ جستجو
  final String query;

  /// متن اصلی انتخاب‌شده
  final String original;

  /// مدخل‌های یافت‌شده (برای عبارت‌های ناشناخته، واژه‌به‌واژه)
  final List<DictionaryEntry> entries;

  /// واژه‌هایی که معنی‌شان پیدا نشد
  final List<String> notFound;

  bool get found => entries.isNotEmpty;
  bool get isPhrase => query.contains(' ');
}
