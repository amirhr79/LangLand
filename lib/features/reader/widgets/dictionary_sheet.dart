import 'package:flutter/material.dart';

import '../../../core/models/dictionary_entry.dart';
import '../../../core/models/saved_word.dart';
import '../../../core/theme/app_theme.dart';

/// پنل پایین صفحهٔ کتاب‌خوان: معنی فارسی واژه/عبارت انتخاب‌شده + دکمهٔ لایتنر.
class DictionarySheet extends StatelessWidget {
  const DictionarySheet({
    super.key,
    required this.term,
    required this.lookup,
    required this.loading,
    required this.saved,
    required this.sentence,
    required this.onClose,
    required this.onToggleSave,
    required this.onCopy,
    required this.onSpeak,
  });

  final String term;
  final DictionaryLookup? lookup;
  final bool loading;
  final SavedWord? saved;
  final String sentence;
  final VoidCallback onClose;
  final VoidCallback onToggleSave;
  final VoidCallback onCopy;
  final VoidCallback onSpeak;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final bg = isDark ? const Color(0xFF1C232C) : Colors.white;
    final textColor = isDark ? Colors.white : AppColors.ink;
    return Container(
      constraints: BoxConstraints(
        maxHeight: MediaQuery.of(context).size.height * 0.46,
      ),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.20),
            blurRadius: 18,
            offset: const Offset(0, -3),
          ),
        ],
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const SizedBox(height: 8),
          Container(
            width: 42,
            height: 4,
            decoration: BoxDecoration(
              color: Colors.grey.shade400,
              borderRadius: BorderRadius.circular(2),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 6, 6, 0),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    term,
                    textDirection: TextDirection.ltr,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w700,
                      color: textColor,
                    ),
                  ),
                ),
                IconButton(
                  tooltip: 'تلفظ',
                  onPressed: onSpeak,
                  icon: const Icon(Icons.volume_up_outlined),
                ),
                IconButton(
                  tooltip: 'کپی',
                  onPressed: onCopy,
                  icon: const Icon(Icons.copy_outlined, size: 20),
                ),
                IconButton(
                  tooltip: 'بستن',
                  onPressed: onClose,
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
          ),
          Flexible(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(16, 2, 16, 8),
              child: _buildBody(context, isDark),
            ),
          ),
          if (sentence.isNotEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: isDark
                      ? Colors.white.withValues(alpha: 0.06)
                      : const Color(0xFFF1F5F9),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'جملهٔ کتاب',
                      style: TextStyle(
                          fontSize: 11, color: Colors.grey.shade500),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      sentence,
                      textDirection: TextDirection.ltr,
                      maxLines: 4,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 13,
                        height: 1.6,
                        fontStyle: FontStyle.italic,
                        color: isDark ? Colors.white70 : Colors.black87,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 2, 16, 16),
            child: Row(
              children: [
                if (saved != null) ...[
                  Container(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 10, vertical: 6),
                    decoration: BoxDecoration(
                      color: AppColors.green.withValues(alpha: 0.18),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.check_circle,
                            size: 16, color: AppColors.green),
                        SizedBox(width: 4),
                        Text(
                          'ذخیره شده',
                          style: TextStyle(
                              fontSize: 12,
                              color: AppColors.green,
                              fontWeight: FontWeight.w500),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                ],
                Expanded(
                  child: SizedBox(
                    height: 48,
                    child: saved != null
                        ? OutlinedButton.icon(
                            onPressed: onToggleSave,
                            icon: const Icon(Icons.delete_outline,
                                color: AppColors.red),
                            label: const Text(
                              'حذف از لایتنر',
                              style: TextStyle(color: AppColors.red),
                            ),
                            style: OutlinedButton.styleFrom(
                              side: const BorderSide(color: AppColors.red),
                            ),
                          )
                        : FilledButton.icon(
                            onPressed: onToggleSave,
                            icon: const Icon(Icons.add),
                            label: const Text('افزودن به لایتنر'),
                          ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildBody(BuildContext context, bool isDark) {
    if (loading) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 24),
        child: Center(child: CircularProgressIndicator()),
      );
    }
    final result = lookup;
    if (result == null) return const SizedBox.shrink();
    if (!result.found) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'در دیکشنری پیدا نشد',
              style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
            ),
            const SizedBox(height: 6),
            Text(
              'می‌توانید این واژه را به لایتنر اضافه کنید و بعداً معنی دلخواهتان را در بخش لایتنر ویرایش کنید.',
              style: TextStyle(
                  fontSize: 12.5,
                  height: 1.8,
                  color: Colors.grey.shade500),
            ),
          ],
        ),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final entry in result.entries) _entrySection(entry, isDark),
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
    );
  }

  Widget _entrySection(DictionaryEntry entry, bool isDark) {
    final lines = entry.meaningLines;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (lookup != null && lookup!.entries.length > 1)
          Padding(
            padding: const EdgeInsets.only(top: 8, bottom: 2),
            child: Text(
              entry.term,
              textDirection: TextDirection.ltr,
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w700,
                color: AppColors.primary,
              ),
            ),
          ),
        for (final line in lines)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 3),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('•  ',
                    style: TextStyle(color: AppColors.primary, fontSize: 15)),
                Expanded(
                  child: Text(
                    line,
                    textDirection: TextDirection.rtl,
                    style: TextStyle(
                      fontSize: 15.5,
                      height: 1.8,
                      color: isDark ? Colors.white : AppColors.ink,
                    ),
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}
