import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/models/leitner_stats.dart';
import '../../core/models/saved_word.dart';
import '../../core/state/app_state.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/text_utils.dart';
import 'review_page.dart';
import 'word_detail_page.dart';

/// جعبهٔ لایتنر: آمار، شروع مرور و فهرست واژه‌های ذخیره‌شده.
class LeitnerPage extends StatefulWidget {
  const LeitnerPage({super.key});

  @override
  State<LeitnerPage> createState() => _LeitnerPageState();
}

class _LeitnerPageState extends State<LeitnerPage> {
  final _searchController = TextEditingController();
  String _query = '';
  String _filter = 'all';

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  List<SavedWord> _filtered(List<SavedWord> words) {
    Iterable<SavedWord> it = words;
    switch (_filter) {
      case 'new':
        it = it.where((w) => w.isNew);
      case 'learning':
        it = it.where((w) => !w.isNew && w.state != 2);
      case 'review':
        it = it.where((w) => w.state == 2);
      case 'learned':
        it = it.where((w) => w.isLearned);
    }
    if (_query.isNotEmpty) {
      final q = _query.toLowerCase();
      it = it.where(
          (w) => w.term.toLowerCase().contains(q) || w.meaning.contains(_query));
    }
    return it.toList();
  }

  SavedWord? _nextDue(List<SavedWord> words) {
    final now = DateTime.now().toUtc().millisecondsSinceEpoch;
    SavedWord? next;
    for (final w in words) {
      if (w.due > now && (next == null || w.due < next.due)) next = w;
    }
    return next;
  }

  Future<void> _addManual() async {
    final state = context.read<AppState>();
    final messenger = ScaffoldMessenger.of(context);
    final termController = TextEditingController();
    final meaningController = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('افزودن واژهٔ دستی'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: termController,
              textDirection: TextDirection.ltr,
              decoration: const InputDecoration(
                labelText: 'واژه یا عبارت انگلیسی',
                hintText: 'serendipity',
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: meaningController,
              textDirection: TextDirection.rtl,
              maxLines: 2,
              decoration: const InputDecoration(labelText: 'معنی فارسی'),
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
            child: const Text('افزودن'),
          ),
        ],
      ),
    );
    if (ok == true) {
      final term = termController.text.trim();
      if (term.isNotEmpty) {
        await state.addWord(
          bookId: null,
          term: term,
          meaning: meaningController.text.trim(),
        );
        messenger.showSnackBar(
          const SnackBar(content: Text('به لایتنر اضافه شد ✓')),
        );
      }
    }
    termController.dispose();
    meaningController.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final stats = state.stats;
    final words = _filtered(state.words);
    final next = _nextDue(state.words);

    return Scaffold(
      appBar: AppBar(
        title: const Text('جعبه لایتنر'),
        actions: [
          IconButton(
            tooltip: 'افزودن واژهٔ دستی',
            icon: const Icon(Icons.add),
            onPressed: _addManual,
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
        children: [
          _StatsCard(stats: stats),
          const SizedBox(height: 12),
          _ReviewCard(
            dueCount: stats.dueCount,
            nextDue: next,
            onStart: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const ReviewPage()),
            ),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _searchController,
            onChanged: (v) => setState(() => _query = v.trim()),
            decoration: InputDecoration(
              hintText: 'جستجو در واژه‌ها…',
              prefixIcon: const Icon(Icons.search),
              suffixIcon: _query.isNotEmpty
                  ? IconButton(
                      icon: const Icon(Icons.clear),
                      onPressed: () {
                        _searchController.clear();
                        setState(() => _query = '');
                      },
                    )
                  : null,
            ),
          ),
          const SizedBox(height: 10),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (final (value, label) in const [
                  ('all', 'همه'),
                  ('new', 'جدید'),
                  ('learning', 'در حال یادگیری'),
                  ('review', 'مرور'),
                  ('learned', 'آموخته'),
                ])
                  Padding(
                    padding: const EdgeInsets.only(left: 6),
                    child: ChoiceChip(
                      label: Text(label),
                      selected: _filter == value,
                      onSelected: (_) => setState(() => _filter = value),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 8),
          if (words.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 40),
              child: Center(
                child: Text(
                  state.words.isEmpty
                      ? 'هنوز واژه‌ای ذخیره نکرده‌اید.\nدر کتاب‌خوان، واژه‌های ناآشنا را انتخاب و ذخیره کنید.'
                      : 'موردی مطابق فیلتر پیدا نشد',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                      fontSize: 13,
                      height: 2,
                      color: Colors.grey.shade500),
                ),
              ),
            )
          else
            ...words.map(
              (w) => _WordTile(
                word: w,
                bookTitle: state.bookById(w.bookId)?.title,
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => WordDetailPage(word: w),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _StatsCard extends StatelessWidget {
  const _StatsCard({required this.stats});

  final LeitnerStats stats;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1C232C) : Colors.white,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        children: [
          const Text(
            'همه جعبه‌ها',
            style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              _StatBox(
                  count: stats.newCount, label: 'کارت‌های جدید', color: AppColors.green),
              const SizedBox(width: 8),
              _StatBox(
                  count: stats.learningCount,
                  label: 'یادگیری',
                  color: Colors.grey),
              const SizedBox(width: 8),
              _StatBox(
                  count: stats.dueCount, label: 'مرور', color: AppColors.primary),
              const SizedBox(width: 8),
              _StatBox(
                  count: stats.learnedCount,
                  label: 'آموخته شده',
                  color: AppColors.primaryDeep),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            'مجموع: ${faDigits(stats.total)} واژه',
            style: TextStyle(fontSize: 12, color: Colors.grey.shade500),
          ),
        ],
      ),
    );
  }
}

class _StatBox extends StatelessWidget {
  const _StatBox({
    required this.count,
    required this.label,
    required this.color,
  });

  final int count;
  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 4),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.16),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          children: [
            Text(
              faDigits(count),
              style: TextStyle(
                  fontSize: 20, fontWeight: FontWeight.w700, color: color),
            ),
            const SizedBox(height: 2),
            Text(
              label,
              textAlign: TextAlign.center,
              maxLines: 2,
              style: TextStyle(fontSize: 10.5, color: color, height: 1.4),
            ),
          ],
        ),
      ),
    );
  }
}

class _ReviewCard extends StatelessWidget {
  const _ReviewCard({
    required this.dueCount,
    required this.nextDue,
    required this.onStart,
  });

  final int dueCount;
  final SavedWord? nextDue;
  final VoidCallback onStart;

  @override
  Widget build(BuildContext context) {
    if (dueCount > 0) {
      return SizedBox(
        height: 56,
        width: double.infinity,
        child: FilledButton.icon(
          onPressed: onStart,
          icon: const Icon(Icons.play_arrow_rounded),
          label: Text(
            'شروع مرور • ${faDigits(dueCount)} کارت آماده',
            style: const TextStyle(fontSize: 15.5),
          ),
        ),
      );
    }
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1C232C) : Colors.white,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        children: [
          const Text(
            '🎉 همهٔ کارت‌ها مرور شده‌اند',
            style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700),
          ),
          if (nextDue != null) ...[
            const SizedBox(height: 6),
            Text(
              'نزدیک‌ترین مرور: ${dueLabel(nextDue!.dueDate)}',
              style: TextStyle(fontSize: 12, color: Colors.grey.shade500),
            ),
          ],
        ],
      ),
    );
  }
}

class _WordTile extends StatelessWidget {
  const _WordTile({
    required this.word,
    required this.bookTitle,
    required this.onTap,
  });

  final SavedWord word;
  final String? bookTitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final ready = word.due <= DateTime.now().toUtc().millisecondsSinceEpoch;
    final chipColor = word.isNew
        ? AppColors.green
        : ready
            ? AppColors.primary
            : Colors.grey;
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1C232C) : Colors.white,
        borderRadius: BorderRadius.circular(14),
      ),
      child: ListTile(
        onTap: onTap,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
        title: Text(
          word.term,
          textDirection: TextDirection.ltr,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
        ),
        subtitle: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              word.meaning.isEmpty
                  ? 'بدون معنی — برای ویرایش لمس کنید'
                  : word.meaning,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 12.5, height: 1.6),
            ),
            if (bookTitle != null)
              Text(
                '📖 $bookTitle',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 11, color: Colors.grey.shade500),
              ),
          ],
        ),
        trailing: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          decoration: BoxDecoration(
            color: chipColor.withValues(alpha: 0.15),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Text(
            dueLabel(word.dueDate, isNew: word.isNew),
            style: TextStyle(
                fontSize: 11, color: chipColor, fontWeight: FontWeight.w500),
          ),
        ),
      ),
    );
  }
}
