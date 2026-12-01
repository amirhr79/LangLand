import 'dart:math' as math;

/// ابزارهای متن: نرمال‌سازی واژه، ریشه‌یابی سادهٔ انگلیسی، استخراج جمله و ارقام فارسی.
library;

const List<String> _faDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

/// تبدیل ارقام انگلیسی به فارسی (برای نمایش آمار و پیشرفت).
String faDigits(Object? value) {
  final s = value?.toString() ?? '';
  final b = StringBuffer();
  for (final rune in s.runes) {
    if (rune >= 0x30 && rune <= 0x39) {
      b.write(_faDigits[rune - 0x30]);
    } else {
      b.writeCharCode(rune);
    }
  }
  return b.toString();
}

/// یکسان‌سازی فاصله‌ها و حذف نویز جهت‌نما.
String collapseWhitespace(String input) {
  return input
      .replaceAll('\u200f', '')
      .replaceAll('\u200e', '')
      .replaceAll(RegExp(r'\s+'), ' ')
      .trim();
}

const String _edgePunct = r'''\s'"()‘’“”,.;:!?…،؛؟\[\]{}<>*''';

/// کلید جستجوی دیکشنری — باید دقیقاً با منطق ساخت پایگاه دادهٔ دیکشنری یکسان باشد.
String normalizeTerm(String input) {
  var s = input.replaceAll('\u2019', "'").replaceAll('\u2018', "'");
  s = s.replaceAll('\u2013', '-').replaceAll('\u2014', '-');
  s = s.toLowerCase();
  s = collapseWhitespace(s);
  return s.replaceAll(RegExp('^[$_edgePunct]+|[$_edgePunct]+\$'), '');
}

bool _isConsonant(String ch) => !'aeiou'.contains(ch);

/// نگاشت بی‌قاعده‌های پرکاربرد (پشتیبان؛ خود دیکشنری بسیاری از صرف‌ها را دارد).
const Map<String, String> kIrregulars = {
  'am': 'be', 'is': 'be', 'are': 'be', 'was': 'be', 'were': 'be',
  'been': 'be', 'being': 'be',
  'has': 'have', 'had': 'have',
  'does': 'do', 'did': 'do', 'done': 'do',
  'goes': 'go', 'went': 'go', 'gone': 'go',
  'says': 'say', 'said': 'say',
  'made': 'make',
  'saw': 'see', 'seen': 'see',
  'took': 'take', 'taken': 'take',
  'came': 'come',
  'gave': 'give', 'given': 'give',
  'got': 'get', 'gotten': 'get',
  'knew': 'know', 'known': 'know',
  'thought': 'think',
  'found': 'find',
  'told': 'tell',
  'brought': 'bring',
  'bought': 'buy',
  'caught': 'catch',
  'taught': 'teach',
  'felt': 'feel',
  'left': 'leave',
  'lost': 'lose',
  'met': 'meet',
  'paid': 'pay',
  'put': 'put',
  'read': 'read',
  'ran': 'run',
  'sang': 'sing', 'sung': 'sing',
  'sat': 'sit',
  'slept': 'sleep',
  'spoke': 'speak', 'spoken': 'speak',
  'stood': 'stand',
  'swam': 'swim', 'swum': 'swim',
  'taught': 'teach',
  'threw': 'throw', 'thrown': 'throw',
  'understood': 'understand',
  'woke': 'wake', 'woken': 'wake',
  'won': 'win',
  'wrote': 'write', 'written': 'write',
  'children': 'child',
  'men': 'man',
  'women': 'woman',
  'teeth': 'tooth',
  'feet': 'foot',
  'mice': 'mouse',
  'geese': 'goose',
  'people': 'person',
  'better': 'good', 'best': 'good',
  'worse': 'bad', 'worst': 'bad',
  'more': 'many', 'most': 'many',
  'further': 'far', 'farther': 'far',
};

/// نامزدهای ریشه‌یابی برای واژه‌ای که در دیکشنری پیدا نشده است.
List<String> stemCandidates(String word) {
  final out = <String>[];
  void add(String w) {
    if (w.length > 1 && w != word && !out.contains(w)) out.add(w);
  }

  void undouble(String base) {
    if (base.length > 2 &&
        _isConsonant(base[base.length - 1]) &&
        base[base.length - 1] == base[base.length - 2]) {
      add(base.substring(0, base.length - 1));
    }
  }

  final irregular = kIrregulars[word];
  if (irregular != null) add(irregular);

  // مالکیت
  if (word.endsWith("'s")) add(word.substring(0, word.length - 2));
  if (word.endsWith("s'")) add(word.substring(0, word.length - 1));

  // جمع
  if (word.endsWith('ies') && word.length > 4) {
    add('${word.substring(0, word.length - 3)}y');
  }
  if (word.endsWith('ves') && word.length > 4) {
    add('${word.substring(0, word.length - 3)}f');
    add('${word.substring(0, word.length - 3)}fe');
  }
  if (word.endsWith('es') && word.length > 3) {
    final base = word.substring(0, word.length - 2);
    if (base.endsWith('s') ||
        base.endsWith('x') ||
        base.endsWith('z') ||
        base.endsWith('ch') ||
        base.endsWith('sh')) {
      add(base);
    }
  }
  if (word.endsWith('s') && !word.endsWith('ss') && word.length > 3) {
    add(word.substring(0, word.length - 1));
  }

  // گذشتهٔ ساده
  if (word.endsWith('ied') && word.length > 4) {
    add('${word.substring(0, word.length - 3)}y');
  }
  if (word.endsWith('ed') && word.length > 3) {
    final base = word.substring(0, word.length - 2);
    add(base);
    add('${base}e');
    undouble(base);
  }

  // استمراری
  if (word.endsWith('ing') && word.length > 4) {
    final base = word.substring(0, word.length - 3);
    add(base);
    add('${base}e');
    undouble(base);
  }

  // قید
  if (word.endsWith('ily') && word.length > 4) {
    add('${word.substring(0, word.length - 3)}y');
  }
  if (word.endsWith('ly') && word.length > 4) {
    add(word.substring(0, word.length - 2));
  }

  // برتر/برترین
  if (word.endsWith('er') && word.length > 3) {
    final base = word.substring(0, word.length - 2);
    add(base);
    add('${base}e');
    undouble(base);
  }
  if (word.endsWith('est') && word.length > 4) {
    final base = word.substring(0, word.length - 3);
    add(base);
    add('${base}e');
    undouble(base);
  }

  return out;
}

const List<String> _abbreviations = [
  'Mr.', 'Mrs.', 'Ms.', 'Dr.', 'Prof.', 'St.', 'Jr.', 'Sr.', 'vs.', 'etc.',
  'e.g.', 'i.e.', 'No.', 'Fig.', 'Capt.', 'Lt.', 'Sgt.', 'Rev.', 'Hon.',
  'U.S.', 'U.K.', 'a.m.', 'p.m.',
];

/// شکستن متن به جمله‌ها (با محافظت از نقطه‌های اختصارها).
List<String> splitSentences(String text) {
  var protected = text;
  final tokens = <String>[];
  for (var i = 0; i < _abbreviations.length; i++) {
    final token = '\u0000$i\u0000';
    protected = protected.replaceAll(_abbreviations[i], token);
    tokens.add(token);
  }
  final parts = protected.split(RegExp(r'(?<=[.!?…])["’”)\]]*\s+'));
  final result = <String>[];
  for (var part in parts) {
    for (var i = 0; i < tokens.length; i++) {
      part = part.replaceAll(tokens[i], _abbreviations[i]);
    }
    final t = part.trim();
    if (t.isNotEmpty) result.add(t);
  }
  return result;
}

/// یافتن جمله(های) دربرگیرندهٔ متن انتخاب‌شده در متن صفحهٔ کتاب.
/// اگر یافت نشود، خود انتخاب به‌عنوان زمینه برگردانده می‌شود.
String extractSentence(String pageText, String selection) {
  final text = collapseWhitespace(pageText);
  final sel = collapseWhitespace(selection);
  if (sel.isEmpty) return '';
  if (text.isEmpty) return sel;

  final selLower = sel.toLowerCase();
  final sentences = splitSentences(text);
  final buffer = StringBuffer();
  var found = false;
  for (final s in sentences) {
    if (s.toLowerCase().contains(selLower)) {
      if (buffer.isNotEmpty) buffer.write(' ');
      buffer.write(s);
      found = true;
    } else if (found) {
      break;
    }
  }
  if (!found) {
    // شاید نقل‌قول‌ها متفاوت باشند؛ تلاش با آپوستروف کتابی
    final alt = selLower.replaceAll("'", '\u2019');
    for (final s in sentences) {
      if (s.toLowerCase().contains(alt)) {
        if (buffer.isNotEmpty) buffer.write(' ');
        buffer.write(s);
        found = true;
      } else if (found) {
        break;
      }
    }
  }
  if (!found) return sel;

  var out = buffer.toString();
  if (out.length > 420) {
    final i = out.toLowerCase().indexOf(selLower);
    final at = i < 0 ? 0 : i;
    final start = math.max(0, at - 120);
    final end = math.min(out.length, at + sel.length + 220);
    out = (start > 0 ? '…' : '') +
        out.substring(start, end) +
        (end < out.length ? '…' : '');
  }
  return out;
}

/// قالب‌بندی فاصلهٔ زمانی تا مرور بعدی به فارسی.
String formatInterval(Duration d) {
  if (d.inSeconds <= 0) return 'الان';
  if (d.inMinutes < 1) return '${faDigits(d.inSeconds)} ثانیه';
  if (d.inMinutes < 60) return '${faDigits(d.inMinutes)} دقیقه';
  if (d.inHours < 24) return '${faDigits(d.inHours)} ساعت';
  if (d.inDays < 30) return '${faDigits(d.inDays)} روز';
  if (d.inDays < 365) return '${faDigits(d.inDays ~/ 30)} ماه';
  return '${faDigits(d.inDays ~/ 365)} سال';
}

/// برچسب وضعیت موعد مرور کارت.
String dueLabel(DateTime due, {bool isNew = false, DateTime? now}) {
  final n = (now ?? DateTime.now().toUtc());
  final diff = due.difference(n);
  if (isNew) return 'جدید';
  if (diff.inSeconds <= 0) return 'آمادهٔ مرور';
  if (diff.inMinutes < 60) return '${faDigits(diff.inMinutes)} دقیقه';
  if (diff.inHours < 24) return '${faDigits(diff.inHours)} ساعت';
  if (diff.inDays < 30) return '${faDigits(diff.inDays)} روز';
  return '${faDigits(diff.inDays ~/ 30)} ماه';
}
