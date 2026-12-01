import 'package:flutter_test/flutter_test.dart';
import 'package:langland/core/utils/text_utils.dart';

void main() {
  group('normalizeTerm', () {
    test('lowercases and trims', () {
      expect(normalizeTerm('  Street  '), 'street');
    });
    test('collapses whitespace', () {
      expect(normalizeTerm('look   after'), 'look after');
    });
    test('strips edge punctuation', () {
      expect(normalizeTerm('"Hello!"'), 'hello');
      expect(normalizeTerm('(word),'), 'word');
    });
    test('keeps internal apostrophe', () {
      expect(normalizeTerm("don't"), "don't");
    });
    test('normalizes typographic quotes and dashes', () {
      expect(normalizeTerm('don\u2019t'), "don't");
      expect(normalizeTerm('well\u2013known'), 'well-known');
    });
    test('strips persian comma at edges', () {
      expect(normalizeTerm('،street،'), 'street');
    });
  });

  group('stemCandidates', () {
    test('plural -s', () {
      expect(stemCandidates('cats'), contains('cat'));
    });
    test('plural -ies', () {
      expect(stemCandidates('cities'), contains('city'));
    });
    test('plural -ves', () {
      expect(stemCandidates('wolves'), contains('wolf'));
    });
    test('-ed with doubling', () {
      expect(stemCandidates('stopped'), contains('stop'));
    });
    test('-ed with silent e', () {
      expect(stemCandidates('moved'), contains('move'));
    });
    test('-ing with silent e', () {
      expect(stemCandidates('making'), contains('make'));
    });
    test('-ing with doubling', () {
      expect(stemCandidates('running'), contains('run'));
    });
    test('irregular verbs', () {
      expect(stemCandidates('went'), contains('go'));
      expect(stemCandidates('brought'), contains('bring'));
    });
    test('irregular plurals', () {
      expect(stemCandidates('children'), contains('child'));
      expect(stemCandidates('teeth'), contains('tooth'));
    });
    test('adverb -ily', () {
      expect(stemCandidates('happily'), contains('happy'));
    });
  });

  group('splitSentences', () {
    test('splits on . ! ?', () {
      final s = splitSentences('Hello world. How are you? Fine!');
      expect(s.length, 3);
    });
    test('protects abbreviations', () {
      final s = splitSentences('Mr. Smith went home. He slept.');
      expect(s.length, 2);
      expect(s.first, startsWith('Mr. Smith'));
    });
  });

  group('extractSentence', () {
    const page =
        "Mr. Sherlock Holmes lives at 221B Baker Street, in the middle of London. "
        "My story begins in Baker Street, one morning in 1889, when a man knocked on the door. "
        "I heard the man say, 'Mr Holmes? My name is Dr Mortimer.'";

    test('finds the containing sentence', () {
      final s = extractSentence(page, 'middle of London');
      expect(s, startsWith('Mr. Sherlock Holmes'));
      expect(s, endsWith('London.'));
    });

    test('abbreviation does not split the sentence', () {
      final s = extractSentence(page, 'Sherlock');
      expect(s, contains('Mr. Sherlock Holmes'));
      expect(s, endsWith('London.'));
    });

    test('selection appearing in several sentences joins them', () {
      final s = extractSentence(page, 'Baker Street');
      expect(s, contains('London.'));
      expect(s, contains('knocked on the door.'));
    });

    test('falls back to the selection when not found', () {
      expect(extractSentence(page, 'nonexistent phrase'), 'nonexistent phrase');
    });

    test('empty page returns selection', () {
      expect(extractSentence('', 'word'), 'word');
    });

    test('normalizes whitespace of page text', () {
      final s = extractSentence('Hello\n  world.  Again here.', 'world');
      expect(s, 'Hello world.');
    });
  });

  group('faDigits', () {
    test('converts numbers', () {
      expect(faDigits(123), '۱۲۳');
    });
    test('mixed text', () {
      expect(faDigits('48 صفحه'), '۴۸ صفحه');
    });
  });

  group('formatInterval', () {
    test('minutes', () {
      expect(formatInterval(const Duration(minutes: 10)), '۱۰ دقیقه');
    });
    test('hours', () {
      expect(formatInterval(const Duration(hours: 5)), '۵ ساعت');
    });
    test('days', () {
      expect(formatInterval(const Duration(days: 3)), '۳ روز');
    });
    test('months', () {
      expect(formatInterval(const Duration(days: 60)), '۲ ماه');
    });
    test('years', () {
      expect(formatInterval(const Duration(days: 800)), '۲ سال');
    });
  });

  group('dueLabel', () {
    final now = DateTime.utc(2026, 1, 1, 12);
    test('new card', () {
      expect(dueLabel(now, isNew: true, now: now), 'جدید');
    });
    test('due now', () {
      expect(dueLabel(now, now: now), 'آمادهٔ مرور');
    });
    test('future days', () {
      expect(dueLabel(now.add(const Duration(days: 3)), now: now), '۳ روز');
    });
  });
}
