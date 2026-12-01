import 'package:flutter/material.dart';
import 'package:fsrs/fsrs.dart' show Rating;
import 'package:provider/provider.dart';

import '../../core/models/saved_word.dart';
import '../../core/state/app_state.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/text_utils.dart';

/// جلسهٔ مرور فلش‌کارت با زمان‌بندی FSRS.
/// کارت‌های یادگیری که زود سررسید می‌شوند، در همین جلسه دوباره پرسیده می‌شوند.
class ReviewPage extends StatefulWidget {
  const ReviewPage({super.key, this.wordIds});

  final List<int>? wordIds;

  @override
  State<ReviewPage> createState() => _ReviewPageState();
}

class _ReviewPageState extends State<ReviewPage> {
  List<SavedWord> _queue = [];
  int _index = 0;
  bool _loading = true;
  bool _done = false;
  bool _revealed = false;
  Map<Rating, Duration> _intervals = {};
  final Map<int, int> _requeues = {};
  final Map<Rating, int> _counts = {for (final r in Rating.values) r: 0};
  int _reviewed = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final state = context.read<AppState>();
    List<SavedWord> words;
    final ids = widget.wordIds;
    if (ids != null) {
      words = state.words.where((w) => ids.contains(w.id)).toList();
    } else {
      words = await state.leitner.dueQueue();
    }
    if (!mounted) return;
    setState(() {
      _queue = words;
      _loading = false;
      _done = words.isEmpty;
    });
    if (words.isNotEmpty) _prepareCard();
  }

  SavedWord get _current => _queue[_index];

  void _prepareCard() {
    final state = context.read<AppState>();
    setState(() {
      _revealed = false;
      _intervals = state.leitner.previewIntervals(_current);
    });
  }

  Future<void> _rate(Rating rating) async {
    final state = context.read<AppState>();
    final word = _current;
    final updated = await state.reviewWord(word, rating);
    if (!mounted) return;
    _counts[rating] = (_counts[rating] ?? 0) + 1;
    _reviewed++;
    final now = DateTime.now().toUtc().millisecondsSinceEpoch;
    final delay = updated.due - now;
    if (delay <= const Duration(minutes: 10).inMilliseconds &&
        (_requeues[word.id] ?? 0) < 4) {
      _requeues[word.id] = (_requeues[word.id] ?? 0) + 1;
      _queue.add(updated);
    }
    setState(() => _index++);
    if (_index >= _queue.length) {
      setState(() => _done = true);
    } else {
      _prepareCard();
    }
  }

  Future<void> _deleteCurrent() async {
    final state = context.read<AppState>();
    final word = _current;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('حذف واژه'),
        content: Text('«${word.term}» برای همیشه از لایتنر حذف شود؟'),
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
    if (ok != true || !mounted) return;
    await state.deleteWord(word.id);
    if (!mounted) return;
    setState(() {
      _queue.removeAt(_index);
      if (_index >= _queue.length) _done = true;
    });
    if (!_done) _prepareCard();
  }

  Future<void> _editCurrent() async {
    final state = context.read<AppState>();
    final word = _current;
    final meaningController = TextEditingController(text: word.meaning);
    final sentenceController = TextEditingController(text: word.sentence);
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('ویرایش «${word.term}»'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: meaningController,
              textDirection: TextDirection.rtl,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'معنی فارسی'),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: sentenceController,
              textDirection: TextDirection.ltr,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'جملهٔ نمونه'),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('انصراف'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('ذخیره'),
          ),
        ],
      ),
    );
    if (ok == true) {
      final updated = word.copyWith(
        meaning: meaningController.text.trim(),
        sentence: sentenceController.text.trim(),
      );
      await state.updateWord(updated);
      if (mounted) setState(() => _queue[_index] = updated);
    }
    meaningController.dispose();
    sentenceController.dispose();
  }

  void _showExample() {
    final word = _current;
    showModalBottomSheet<void>(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'جملهٔ کتاب',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 12),
              if (word.sentence.isEmpty)
                Text(
                  'جمله‌ای برای این واژه ذخیره نشده است.',
                  style: TextStyle(color: Colors.grey.shade500),
                )
              else
                SelectableText(
                  word.sentence,
                  textDirection: TextDirection.ltr,
                  style: const TextStyle(fontSize: 15, height: 1.9),
                ),
              const SizedBox(height: 12),
              Text(
                word.term,
                textDirection: TextDirection.ltr,
                style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: AppColors.primary),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _speak() async {
    final ok = await context.read<AppState>().tts.speak(_current.term);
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
    return Scaffold(
      appBar: AppBar(
        title: Text(
          _done
              ? 'پایان مرور'
              : 'مرور • ${faDigits(_index + 1)} از ${faDigits(_queue.length)}',
          style: const TextStyle(fontSize: 16),
        ),
        leading: IconButton(
          icon: const Icon(Icons.close),
          tooltip: 'خروج از مرور',
          onPressed: () => Navigator.pop(context),
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _done
              ? _buildSummary()
              : _buildCard(state),
    );
  }

  Widget _buildCard(AppState state) {
    final word = _current;
    final bookTitle = state.bookById(word.bookId)?.title;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Column(
      children: [
        LinearProgressIndicator(
          value: _queue.isEmpty ? 0 : _index / _queue.length,
          minHeight: 3,
        ),
        Expanded(
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: _revealed ? null : () => setState(() => _revealed = true),
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: Column(
                children: [
                  const SizedBox(height: 24),
                  Text(
                    word.term,
                    textDirection: TextDirection.ltr,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 34,
                      fontWeight: FontWeight.w700,
                      color: isDark ? Colors.white : AppColors.ink,
                    ),
                  ),
                  const SizedBox(height: 18),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    alignment: WrapAlignment.center,
                    children: [
                      ActionChip(
                        avatar: const Icon(Icons.notes_outlined, size: 18),
                        label: const Text('مثال'),
                        onPressed: _showExample,
                      ),
                      ActionChip(
                        avatar: const Icon(Icons.edit_outlined, size: 18),
                        label: const Text('ویرایش'),
                        onPressed: _editCurrent,
                      ),
                      ActionChip(
                        avatar: const Icon(Icons.delete_outline, size: 18),
                        label: const Text('حذف'),
                        onPressed: _deleteCurrent,
                      ),
                      ActionChip(
                        avatar: const Icon(Icons.volume_up_outlined, size: 18),
                        label: const Text('تلفظ'),
                        onPressed: _speak,
                      ),
                    ],
                  ),
                  const SizedBox(height: 28),
                  if (!_revealed)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 32),
                      child: Text(
                        'برای دیدن پاسخ لمس کنید',
                        style: TextStyle(
                            fontSize: 14, color: Colors.grey.shade500),
                      ),
                    )
                  else ...[
                    const Divider(),
                    const SizedBox(height: 12),
                    if (word.meaning.isEmpty)
                      Text(
                        'معنی ثبت نشده — با «ویرایش» اضافه کنید',
                        style: TextStyle(color: Colors.grey.shade500),
                      )
                    else
                      ...word.meaning
                          .split('،')
                          .map((l) => l.trim())
                          .where((l) => l.isNotEmpty)
                          .map(
                            (line) => Padding(
                              padding: const EdgeInsets.symmetric(vertical: 3),
                              child: Text(
                                line,
                                textDirection: TextDirection.rtl,
                                textAlign: TextAlign.center,
                                style: const TextStyle(
                                    fontSize: 19, height: 1.9),
                              ),
                            ),
                          ),
                    if (word.sentence.isNotEmpty) ...[
                      const SizedBox(height: 16),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: isDark
                              ? Colors.white.withValues(alpha: 0.06)
                              : Colors.grey.withValues(alpha: 0.08),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          word.sentence,
                          textDirection: TextDirection.ltr,
                          style: const TextStyle(
                            fontSize: 13.5,
                            height: 1.7,
                            fontStyle: FontStyle.italic,
                          ),
                        ),
                      ),
                    ],
                    if (bookTitle != null) ...[
                      const SizedBox(height: 12),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(Icons.menu_book_outlined,
                              size: 14, color: Colors.grey.shade500),
                          const SizedBox(width: 4),
                          Flexible(
                            child: Text(
                              bookTitle,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                  fontSize: 11.5,
                                  color: Colors.grey.shade500),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ],
                ],
              ),
            ),
          ),
        ),
        if (_revealed)
          _RatingBar(intervals: _intervals, onRate: _rate)
        else
          Container(
            height: 88,
            alignment: Alignment.center,
            child: Text(
              'پاسخ را به یاد بیاورید، سپس صفحه را لمس کنید',
              style: TextStyle(fontSize: 12, color: Colors.grey.shade500),
            ),
          ),
      ],
    );
  }

  Widget _buildSummary() {
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.celebration_outlined,
                size: 72, color: AppColors.green),
            const SizedBox(height: 16),
            const Text(
              'مرور تمام شد!',
              style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 8),
            Text(
              '${faDigits(_reviewed)} مرور انجام شد',
              style: TextStyle(fontSize: 14, color: Colors.grey.shade500),
            ),
            const SizedBox(height: 24),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Theme.of(context).brightness == Brightness.dark
                    ? const Color(0xFF1C232C)
                    : Colors.white,
                borderRadius: BorderRadius.circular(16),
              ),
              child: Column(
                children: [
                  for (final (rating, label, color) in _RatingBar._labels)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      child: Row(
                        children: [
                          Container(
                            width: 12,
                            height: 12,
                            decoration: BoxDecoration(
                                color: color, shape: BoxShape.circle),
                          ),
                          const SizedBox(width: 8),
                          Text(label),
                          const Spacer(),
                          Text(
                            faDigits(_counts[rating] ?? 0),
                            style:
                                const TextStyle(fontWeight: FontWeight.w700),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 24),
            SizedBox(
              width: double.infinity,
              height: 50,
              child: FilledButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('بازگشت'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _RatingBar extends StatelessWidget {
  const _RatingBar({required this.intervals, required this.onRate});

  final Map<Rating, Duration> intervals;
  final ValueChanged<Rating> onRate;

  static const _labels = [
    (Rating.again, 'دوباره', AppColors.red),
    (Rating.hard, 'سخت', AppColors.amber),
    (Rating.good, 'خوب', AppColors.green),
    (Rating.easy, 'آسان', AppColors.primary),
  ];

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
        child: Row(
          children: [
            for (final (rating, label, color) in _labels)
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: Material(
                    color: color,
                    borderRadius: BorderRadius.circular(12),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(12),
                      onTap: () => onRate(rating),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 10),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              label,
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 15,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              formatInterval(
                                  intervals[rating] ?? Duration.zero),
                              style: const TextStyle(
                                  color: Colors.white70, fontSize: 10.5),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
