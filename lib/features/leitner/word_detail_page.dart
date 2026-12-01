import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/models/saved_word.dart';
import '../../core/state/app_state.dart';
import '../../core/utils/text_utils.dart';

/// جزئیات و ویرایش واژهٔ ذخیره‌شده + آمار کارت FSRS.
class WordDetailPage extends StatefulWidget {
  const WordDetailPage({super.key, required this.word});

  final SavedWord word;

  @override
  State<WordDetailPage> createState() => _WordDetailPageState();
}

class _WordDetailPageState extends State<WordDetailPage> {
  late final TextEditingController _termController =
      TextEditingController(text: widget.word.term);
  late final TextEditingController _meaningController =
      TextEditingController(text: widget.word.meaning);
  late final TextEditingController _sentenceController =
      TextEditingController(text: widget.word.sentence);
  late SavedWord _word = widget.word;

  @override
  void dispose() {
    _termController.dispose();
    _meaningController.dispose();
    _sentenceController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final state = context.read<AppState>();
    final messenger = ScaffoldMessenger.of(context);
    final term = _termController.text.trim();
    if (term.isEmpty) {
      messenger.showSnackBar(
        const SnackBar(content: Text('واژه نمی‌تواند خالی باشد')),
      );
      return;
    }
    final updated = _word.copyWith(
      term: term,
      lookupKey: normalizeTerm(term),
      meaning: _meaningController.text.trim(),
      sentence: _sentenceController.text.trim(),
    );
    await state.updateWord(updated);
    if (!mounted) return;
    setState(() => _word = updated);
    messenger.showSnackBar(const SnackBar(content: Text('ذخیره شد')));
  }

  Future<void> _delete() async {
    final state = context.read<AppState>();
    final navigator = Navigator.of(context);
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('حذف واژه'),
        content: Text('«${_word.term}» برای همیشه از لایتنر حذف شود؟'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('انصراف'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('حذف'),
          ),
        ],
      ),
    );
    if (ok == true) {
      await state.deleteWord(_word.id);
      navigator.pop();
    }
  }

  Future<void> _reviewNow() async {
    final state = context.read<AppState>();
    final messenger = ScaffoldMessenger.of(context);
    await state.setWordDueNow(_word.id);
    if (!mounted) return;
    setState(() {
      _word = _word.copyWith(
        due: DateTime.now().toUtc().millisecondsSinceEpoch,
      );
    });
    messenger.showSnackBar(
      const SnackBar(content: Text('این واژه در صف مرور قرار گرفت')),
    );
  }

  String get _stateLabel {
    if (_word.isNew) return 'جدید';
    switch (_word.state) {
      case 1:
        return 'در حال یادگیری';
      case 2:
        return 'مرور';
      case 3:
        return 'بازآموزی';
      default:
        return '—';
    }
  }

  String _date(int ms) {
    final d = DateTime.fromMillisecondsSinceEpoch(ms, isUtc: true).toLocal();
    final m = d.month.toString().padLeft(2, '0');
    final day = d.day.toString().padLeft(2, '0');
    return '${faDigits(d.year)}/${faDigits(m)}/${faDigits(day)}';
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final bookTitle = state.bookById(_word.bookId)?.title;
    return Scaffold(
      appBar: AppBar(
        title: const Text('واژه'),
        actions: [
          IconButton(
            tooltip: 'حذف واژه',
            icon: const Icon(Icons.delete_outline),
            onPressed: _delete,
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          TextField(
            controller: _termController,
            textDirection: TextDirection.ltr,
            style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
            decoration: const InputDecoration(labelText: 'واژه / عبارت انگلیسی'),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _meaningController,
            textDirection: TextDirection.rtl,
            maxLines: 4,
            decoration: const InputDecoration(labelText: 'معنی فارسی'),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _sentenceController,
            textDirection: TextDirection.ltr,
            maxLines: 3,
            decoration: const InputDecoration(labelText: 'جملهٔ نمونه (زمینه)'),
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: SizedBox(
                  height: 48,
                  child: FilledButton.icon(
                    onPressed: _save,
                    icon: const Icon(Icons.save_outlined),
                    label: const Text('ذخیره تغییرات'),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: SizedBox(
                  height: 48,
                  child: OutlinedButton.icon(
                    onPressed: _reviewNow,
                    icon: const Icon(Icons.play_arrow_rounded),
                    label: const Text('مرور الان'),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 20),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Theme.of(context).brightness == Brightness.dark
                  ? const Color(0xFF1C232C)
                  : Colors.white,
              borderRadius: BorderRadius.circular(16),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'وضعیت کارت (FSRS)',
                  style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 8),
                _row('وضعیت', _stateLabel),
                _row('مرور بعدی', dueLabel(_word.dueDate, isNew: _word.isNew)),
                _row(
                    'ثبات (روز)',
                    _word.stability == null
                        ? '—'
                        : faDigits(_word.stability!.toStringAsFixed(1))),
                _row(
                    'دشواری (از ۱۰)',
                    _word.difficulty == null
                        ? '—'
                        : faDigits(_word.difficulty!.toStringAsFixed(1))),
                _row('تعداد مرور', faDigits(_word.reps)),
                _row('دفعات فراموشی', faDigits(_word.lapses)),
                _row('کتاب', bookTitle ?? '—'),
                _row('تاریخ افزودن', _date(_word.createdAt)),
              ],
            ),
          ),
          const SizedBox(height: 24),
        ],
      ),
    );
  }

  Widget _row(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        children: [
          Text(label,
              style: TextStyle(fontSize: 12.5, color: Colors.grey.shade500)),
          const Spacer(),
          Flexible(
            child: Text(
              value,
              textAlign: TextAlign.end,
              style: const TextStyle(
                  fontSize: 13, fontWeight: FontWeight.w500),
            ),
          ),
        ],
      ),
    );
  }
}
