import 'package:flutter/material.dart';

import '../../../core/utils/text_utils.dart';

/// تنظیمات نمایش کتاب‌خوان: اندازهٔ قلم، پس‌زمینه و حالت ورق زدن.
class ReaderSettingsSheet extends StatefulWidget {
  const ReaderSettingsSheet({
    super.key,
    required this.fontSize,
    required this.themeName,
    required this.flowName,
    required this.onFontSize,
    required this.onTheme,
    required this.onFlow,
  });

  final double fontSize;
  final String themeName;
  final String flowName;
  final ValueChanged<double> onFontSize;
  final ValueChanged<String> onTheme;
  final ValueChanged<String> onFlow;

  @override
  State<ReaderSettingsSheet> createState() => _ReaderSettingsSheetState();
}

class _ReaderSettingsSheetState extends State<ReaderSettingsSheet> {
  late double _fontSize = widget.fontSize;
  late String _themeName = widget.themeName;
  late String _flowName = widget.flowName;

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 42,
                height: 4,
                decoration: BoxDecoration(
                  color: Colors.grey.shade400,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            const SizedBox(height: 16),
            const Text(
              'تنظیمات نمایش',
              style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 16),
            Text('اندازهٔ قلم: ${faDigits(_fontSize.round())}',
                style: const TextStyle(fontSize: 13.5)),
            Row(
              children: [
                const Icon(Icons.text_decrease, size: 20),
                Expanded(
                  child: Slider(
                    value: _fontSize.clamp(14.0, 28.0).toDouble(),
                    min: 14,
                    max: 28,
                    divisions: 14,
                    label: faDigits(_fontSize.round()),
                    onChanged: (v) {
                      setState(() => _fontSize = v);
                      widget.onFontSize(v);
                    },
                  ),
                ),
                const Icon(Icons.text_increase, size: 20),
              ],
            ),
            const SizedBox(height: 8),
            const Text('پس‌زمینه', style: TextStyle(fontSize: 13.5)),
            const SizedBox(height: 8),
            SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'light', label: Text('روشن')),
                ButtonSegment(value: 'sepia', label: Text('کاغذی')),
                ButtonSegment(value: 'dark', label: Text('تاریک')),
              ],
              selected: {_themeName},
              onSelectionChanged: (s) {
                setState(() => _themeName = s.first);
                widget.onTheme(s.first);
              },
            ),
            const SizedBox(height: 16),
            const Text('حالت ورق زدن', style: TextStyle(fontSize: 13.5)),
            const SizedBox(height: 8),
            SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'paginated', label: Text('صفحه‌ای')),
                ButtonSegment(value: 'scrolled', label: Text('پیوسته')),
              ],
              selected: {_flowName},
              onSelectionChanged: (s) {
                setState(() => _flowName = s.first);
                widget.onFlow(s.first);
              },
            ),
            const SizedBox(height: 14),
            Text(
              'برای ورق زدن، انگشت را روی صفحه بکشید یا از دکمه‌های پایین صفحه استفاده کنید.\nبرای دیدن معنی، انگشت را روی واژه نگه دارید و متن را انتخاب کنید.',
              style: TextStyle(
                  fontSize: 11.5, height: 1.9, color: Colors.grey.shade500),
            ),
          ],
        ),
      ),
    );
  }
}
