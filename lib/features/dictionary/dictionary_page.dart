import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/models/dictionary_entry.dart';
import '../../core/state/app_state.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/text_utils.dart';

/// دیکشنری مستقل آفلاین: جستجوی واژه/عبارت و افزودن مستقیم به لایتنر.
class DictionaryPage extends StatefulWidget {
  const DictionaryPage({super.key});

  @override
  State<DictionaryPage> createState() => _DictionaryPageState();
}

class _DictionaryPageState extends State<DictionaryPage> {
  final _controller = TextEditingController();
  Timer? _debounce;
  DictionaryLookup? _result;
  bool _searching = false;

  @override
  void dispose() {
    _debounce?.cancel();
    _controller.dispose();
    super.dispose();
  }

  void _onChanged(String value) {
    _debounce?.cancel();
    _debounce =
        Timer(const Duration(milliseconds: 350), () => _search(value));
  }

  Future<void> _search(String raw) async {
    final state = context.read<AppState>();
    final q = raw.trim();
    if (q.isEmpty) {
      setState(() {
        _result = null;
        _searching = false;
      });
      return;
    }
    setState(() => _searching = true);
    final result = await state.dictionary.lookup(q);
    if (!mounted) return;
    setState(() {
      _result = result;
      _searching = false;
    });
  }

  Future<void> _toggleEntry(DictionaryEntry entry) async {
    final state = context.read<AppState>();
    final messenger = ScaffoldMessenger.of(context);
    final existing = state.findWord(null, normalizeTerm(entry.term));
    if (existing != null) {
      await state.deleteWord(existing.id);
      messenger.showSnackBar(const SnackBar(content: Text('از لایتنر حذف شد')));
    } else {
      await state.addWord(
        bookId: null,
        term: entry.term,
        meaning: entry.meaning,
      );
      messenger.showSnackBar(
        const SnackBar(content: Text('به لایتنر اضافه شد ✓')),
      );
    }
  }

  Future<void> _speak(String term) async {
    final ok = await context.read<AppState>().tts.speak(term);
    if (!ok && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('موتور گفتار انگلیسی روی دستگاه در دسترس نیست'),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final result = _result;
    return Scaffold(
      appBar: AppBar(title: const Text('دیکشنری')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          TextField(
            controller: _controller,
            textDirection: TextDirection.ltr,
            textInputAction: TextInputAction.search,
            decoration: InputDecoration(
              hintText: 'جستجوی واژه یا عبارت انگلیسی…',
              prefixIcon: const Icon(Icons.search),
              suffixIcon: _controller.text.isNotEmpty
                  ? IconButton(
                      icon: const Icon(Icons.clear),
                      onPressed: () {
                        _controller.clear();
                        _onChanged('');
                      },
                    )
                  : null,
            ),
            onChanged: _onChanged,
            onSubmitted: _search,
          ),
          const SizedBox(height: 12),
          if (_searching) const LinearProgressIndicator(minHeight: 2),
          if (result == null && !_searching)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 48),
              child: Column(
                children: [
                  Icon(Icons.translate_outlined,
                      size: 72,
                      color: AppColors.primary.withValues(alpha: 0.4)),
                  const SizedBox(height: 16),
                  Text(
                    'واژه‌ای را جستجو کنید',
                    style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        color: Colors.grey.shade600),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'دیکشنری آفلاین انگلیسی → فارسی\nبیش از ۲۴۶٬۰۰۰ مدخل، شامل اصطلاحات و صرف واژه‌ها',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                        fontSize: 12.5,
                        height: 2,
                        color: Colors.grey.shade500),
                  ),
                ],
              ),
            )
          else if (result != null) ...[
            if (!result.found)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: Theme.of(context).brightness == Brightness.dark
                      ? const Color(0xFF1C232C)
                      : Colors.white,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Text(
                  '«${result.original}» در دیکشنری پیدا نشد.',
                  style: const TextStyle(fontSize: 13.5),
                ),
              ),
            for (final entry in result.entries)
              _EntryCard(
                entry: entry,
                saved: state.findWord(null, normalizeTerm(entry.term)) != null,
                onToggle: () => _toggleEntry(entry),
                onSpeak: () => _speak(entry.term),
              ),
            if (result.notFound.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    for (final w in result.notFound)
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 8, vertical: 4),
                        decoration: BoxDecoration(
                          color: Colors.grey.withValues(alpha: 0.15),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          '$w: نامشخص',
                          textDirection: TextDirection.ltr,
                          style: TextStyle(
                              fontSize: 11.5, color: Colors.grey.shade500),
                        ),
                      ),
                  ],
                ),
              ),
          ],
          const SizedBox(height: 24),
        ],
      ),
    );
  }
}

class _EntryCard extends StatelessWidget {
  const _EntryCard({
    required this.entry,
    required this.saved,
    required this.onToggle,
    required this.onSpeak,
  });

  final DictionaryEntry entry;
  final bool saved;
  final VoidCallback onToggle;
  final VoidCallback onSpeak;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1C232C) : Colors.white,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  entry.term,
                  textDirection: TextDirection.ltr,
                  style: const TextStyle(
                      fontSize: 17, fontWeight: FontWeight.w700),
                ),
              ),
              IconButton(
                tooltip: 'تلفظ',
                onPressed: onSpeak,
                icon: const Icon(Icons.volume_up_outlined, size: 22),
              ),
            ],
          ),
          for (final line in entry.meaningLines)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 2),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('•  ',
                      style: TextStyle(color: AppColors.primary, fontSize: 14)),
                  Expanded(
                    child: Text(
                      line,
                      textDirection: TextDirection.rtl,
                      style: const TextStyle(fontSize: 14.5, height: 1.8),
                    ),
                  ),
                ],
              ),
            ),
          const SizedBox(height: 10),
          Align(
            alignment: AlignmentDirectional.centerEnd,
            child: saved
                ? OutlinedButton.icon(
                    onPressed: onToggle,
                    icon: const Icon(Icons.delete_outline,
                        size: 18, color: AppColors.red),
                    label: const Text('حذف از لایتنر',
                        style: TextStyle(color: AppColors.red, fontSize: 12.5)),
                    style: OutlinedButton.styleFrom(
                      side: const BorderSide(color: AppColors.red),
                    ),
                  )
                : FilledButton.tonalIcon(
                    onPressed: onToggle,
                    icon: const Icon(Icons.add, size: 18),
                    label: const Text('افزودن به لایتنر',
                        style: TextStyle(fontSize: 12.5)),
                  ),
          ),
        ],
      ),
    );
  }
}
