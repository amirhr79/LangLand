import 'dart:convert';
import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/state/app_state.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/text_utils.dart';

/// تنظیمات: کتاب‌خوان، FSRS، تلفظ، پشتیبان‌گیری و درباره.
class SettingsPage extends StatelessWidget {
  const SettingsPage({super.key});

  Future<void> _export(BuildContext context) async {
    final state = context.read<AppState>();
    final messenger = ScaffoldMessenger.of(context);
    try {
      final json = await state.backup.exportJson();
      final now = DateTime.now();
      final name =
          'langland-backup-${now.year}${now.month.toString().padLeft(2, '0')}${now.day.toString().padLeft(2, '0')}.json';
      final path = await FilePicker.platform.saveFile(
        dialogTitle: 'ذخیرهٔ فایل پشتیبان',
        fileName: name,
        type: FileType.custom,
        allowedExtensions: ['json'],
        bytes: Uint8List.fromList(utf8.encode(json)),
      );
      if (path != null) {
        messenger.showSnackBar(
          const SnackBar(content: Text('فایل پشتیبان ذخیره شد')),
        );
      }
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('خطا: $e')));
    }
  }

  Future<void> _import(BuildContext context) async {
    final state = context.read<AppState>();
    final messenger = ScaffoldMessenger.of(context);
    try {
      final result = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['json'],
        withData: true,
        dialogTitle: 'انتخاب فایل پشتیبان',
      );
      if (result == null || result.files.isEmpty) return;
      final bytes = result.files.single.bytes;
      if (bytes == null) return;
      final count = await state.backup.importJson(utf8.decode(bytes));
      await state.refreshWords();
      messenger.showSnackBar(
        SnackBar(content: Text('${faDigits(count)} واژهٔ جدید بازیابی شد')),
      );
    } catch (e) {
      messenger.showSnackBar(
        SnackBar(content: Text('بازیابی ناموفق بود: $e')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final s = state.settings;
    return Scaffold(
      appBar: AppBar(title: const Text('تنظیمات')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _section('کتاب‌خوان'),
          _card(
            Column(
              children: [
                ListTile(
                  title: Text(
                      'اندازهٔ قلم: ${faDigits(s.readerFontSize)}'),
                  subtitle: Slider(
                    value: s.readerFontSize
                        .toDouble()
                        .clamp(14.0, 28.0)
                        .toDouble(),
                    min: 14,
                    max: 28,
                    divisions: 14,
                    label: faDigits(s.readerFontSize),
                    onChanged: (v) =>
                        state.setSetting('readerFontSize', v.round()),
                  ),
                ),
                ListTile(
                  title: const Text('پس‌زمینهٔ کتاب‌خوان'),
                  trailing: DropdownButton<String>(
                    value: s.readerTheme,
                    items: const [
                      DropdownMenuItem(value: 'light', child: Text('روشن')),
                      DropdownMenuItem(value: 'sepia', child: Text('کاغذی')),
                      DropdownMenuItem(value: 'dark', child: Text('تاریک')),
                    ],
                    onChanged: (v) {
                      if (v != null) state.setSetting('readerTheme', v);
                    },
                  ),
                ),
              ],
            ),
          ),
          _section('لایتنر (FSRS)'),
          _card(
            Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'نرخ یادآوری هدف: ${faDigits((s.desiredRetention * 100).round())}٪',
                    style: const TextStyle(
                        fontSize: 13.5, fontWeight: FontWeight.w500),
                  ),
                  Slider(
                    value: s.desiredRetention,
                    min: 0.80,
                    max: 0.97,
                    divisions: 17,
                    label:
                        '${faDigits((s.desiredRetention * 100).round())}٪',
                    onChanged: (v) => state.setSetting(
                        'desiredRetention', v.toStringAsFixed(2)),
                  ),
                  Text(
                    'احتمال یادآوری واژه در زمان مرور بعدی. مقدار بالاتر یعنی مرورهای بیشتر و فراموشی کمتر. پیش‌فرض: ۹۰٪',
                    style: TextStyle(
                        fontSize: 11.5,
                        height: 1.9,
                        color: Colors.grey.shade500),
                  ),
                ],
              ),
            ),
          ),
          _section('تلفظ'),
          _card(
            Column(
              children: [
                SwitchListTile(
                  title: const Text('تلفظ صوتی واژه‌ها'),
                  subtitle: const Text('با موتور گفتار دستگاه — آفلاین'),
                  value: s.ttsEnabled,
                  onChanged: (v) => state.setSetting('ttsEnabled', v),
                ),
                if (s.ttsEnabled)
                  ListTile(
                    title: Text(
                        'سرعت گفتار: ${faDigits((s.speechRate * 100).round())}٪'),
                    subtitle: Slider(
                      value: s.speechRate,
                      min: 0.3,
                      max: 0.8,
                      divisions: 10,
                      onChanged: (v) => state.setSetting(
                          'speechRate', v.toStringAsFixed(2)),
                    ),
                  ),
              ],
            ),
          ),
          _section('پشتیبان‌گیری'),
          _card(
            Column(
              children: [
                ListTile(
                  leading: const Icon(Icons.upload_file_outlined),
                  title: const Text('خروجی گرفتن از واژه‌ها (JSON)'),
                  subtitle: const Text('ذخیرهٔ واژه‌ها و پیشرفت مرور در یک فایل'),
                  onTap: () => _export(context),
                ),
                const Divider(height: 1),
                ListTile(
                  leading: const Icon(Icons.download_outlined),
                  title: const Text('بازیابی واژه‌ها از فایل'),
                  subtitle: const Text('موارد تکراری نادیده گرفته می‌شوند'),
                  onTap: () => _import(context),
                ),
              ],
            ),
          ),
          _section('درباره'),
          _card(
            Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(10),
                        child: Image.asset('assets/icon.png',
                            width: 44, height: 44),
                      ),
                      const SizedBox(width: 12),
                      const Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('زبان‌لند ۱٫۰٫۰',
                              style: TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w700)),
                          SizedBox(height: 2),
                          Text(
                            'یادگیری زبان با کتاب‌خوانی — کاملاً آفلاین',
                            style: TextStyle(fontSize: 11.5),
                          ),
                        ],
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Text(
                    '• دیکشنری آفلاین: بیش از ۲۴۶٬۰۰ مدخل انگلیسی→فارسی، شامل اصطلاحات و صرف واژه‌ها (برگرفته از پروژهٔ آزاد English-Persian Kindle Custom Dictionary)\n'
                    '• زمان‌بندی مرور: الگوریتم FSRS از پروژهٔ open-spaced-repetition\n'
                    '• کتاب‌خوان: epub.js\n'
                    '• این برنامه به اینترنت نیاز ندارد و هیچ داده‌ای از دستگاه شما ارسال نمی‌کند.',
                    style: TextStyle(
                        fontSize: 11.5,
                        height: 2.1,
                        color: Colors.grey.shade600),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 24),
        ],
      ),
    );
  }

  Widget _section(String title) {
    return Padding(
      padding: const EdgeInsets.only(top: 8, bottom: 8, right: 4),
      child: Text(
        title,
        style: const TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w700,
            color: AppColors.primary),
      ),
    );
  }

  Widget _card(Widget child) {
    return Card(
      margin: const EdgeInsets.only(bottom: 4),
      elevation: 0,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      child: child,
    );
  }
}
