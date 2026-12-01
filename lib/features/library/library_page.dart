import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/models/book.dart';
import '../../core/state/app_state.dart';
import '../../core/theme/app_theme.dart';
import '../reader/reader_page.dart';
import '../settings/settings_page.dart';
import 'widgets/book_card.dart';

/// کتابخانه: شبکهٔ جلدهای کتاب + وارد کردن EPUB از حافظهٔ گوشی.
class LibraryPage extends StatelessWidget {
  const LibraryPage({super.key});

  Future<void> _importBook(BuildContext context) async {
    final state = context.read<AppState>();
    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);
    var dialogShown = false;
    try {
      final result = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['epub'],
        dialogTitle: 'انتخاب کتاب EPUB',
      );
      if (result == null || result.files.isEmpty) return;
      final path = result.files.single.path;
      if (path == null) return;
      if (!context.mounted) return;
      dialogShown = true;
      showDialog<void>(
        context: context,
        barrierDismissible: false,
        builder: (_) => const _ImportDialog(),
      );
      final book = await state.importBook(File(path));
      if (context.mounted) navigator.pop();
      dialogShown = false;
      messenger.showSnackBar(
        SnackBar(content: Text('«${book.title}» به کتابخانه اضافه شد')),
      );
      navigator.push(
        MaterialPageRoute(builder: (_) => ReaderPage(book: book)),
      );
    } catch (e) {
      if (dialogShown && context.mounted) navigator.pop();
      messenger.showSnackBar(
        SnackBar(content: Text('وارد کردن کتاب ناموفق بود: $e')),
      );
    }
  }

  Future<void> _confirmDelete(BuildContext context, Book book) async {
    final state = context.read<AppState>();
    final messenger = ScaffoldMessenger.of(context);
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('حذف کتاب'),
        content: Text(
          '«${book.title}» از کتابخانه حذف شود؟\n\nواژه‌های ذخیره‌شدهٔ شما در لایتنر باقی می‌مانند.',
        ),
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
      await state.deleteBook(book);
      messenger.showSnackBar(const SnackBar(content: Text('کتاب حذف شد')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    return Scaffold(
      appBar: AppBar(
        title: const Text('کتابخانه'),
        actions: [
          IconButton(
            tooltip: 'تنظیمات',
            icon: const Icon(Icons.settings_outlined),
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const SettingsPage()),
            ),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _importBook(context),
        icon: const Icon(Icons.add),
        label: const Text('افزودن کتاب'),
      ),
      body: !state.ready
          ? const Center(child: CircularProgressIndicator())
          : state.books.isEmpty
              ? _EmptyLibrary(onAdd: () => _importBook(context))
              : GridView.builder(
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
                  gridDelegate:
                      const SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: 2,
                    mainAxisSpacing: 16,
                    crossAxisSpacing: 16,
                    childAspectRatio: 0.62,
                  ),
                  itemCount: state.books.length,
                  itemBuilder: (context, i) {
                    final book = state.books[i];
                    return BookCard(
                      book: book,
                      onTap: () => Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => ReaderPage(book: book),
                        ),
                      ),
                      onDelete: () => _confirmDelete(context, book),
                    );
                  },
                ),
    );
  }
}

class _EmptyLibrary extends StatelessWidget {
  const _EmptyLibrary({required this.onAdd});

  final VoidCallback onAdd;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.auto_stories_outlined,
                size: 84, color: AppColors.primary.withValues(alpha: 0.55)),
            const SizedBox(height: 20),
            const Text(
              'کتابخانه‌ات خالی است',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 10),
            Text(
              'یک کتاب انگلیسی با فرمت EPUB از حافظهٔ گوشی اضافه کن،\nهر واژه‌ای را که نمی‌دانی انتخاب کن و به لایتنر بسپار.',
              textAlign: TextAlign.center,
              style: TextStyle(
                  fontSize: 13.5, height: 1.8, color: Colors.grey.shade600),
            ),
            const SizedBox(height: 24),
            FilledButton.icon(
              onPressed: onAdd,
              icon: const Icon(Icons.add),
              label: const Text('افزودن اولین کتاب'),
            ),
          ],
        ),
      ),
    );
  }
}

class _ImportDialog extends StatelessWidget {
  const _ImportDialog();

  @override
  Widget build(BuildContext context) {
    return const AlertDialog(
      content: Row(
        children: [
          SizedBox(
            width: 26,
            height: 26,
            child: CircularProgressIndicator(strokeWidth: 2.5),
          ),
          SizedBox(width: 18),
          Expanded(child: Text('در حال وارد کردن کتاب…')),
        ],
      ),
    );
  }
}
