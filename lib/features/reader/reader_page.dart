import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_epub_viewer/flutter_epub_viewer.dart';
import 'package:provider/provider.dart';

import '../../core/models/book.dart';
import '../../core/models/dictionary_entry.dart';
import '../../core/models/saved_word.dart';
import '../../core/state/app_state.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/text_utils.dart';
import 'widgets/book_search_sheet.dart';
import 'widgets/dictionary_sheet.dart';
import 'widgets/reader_settings_sheet.dart';

/// کتاب‌خوان EPUB با انتخاب متن، دیکشنری فوری و هایلایت واژه‌های ذخیره‌شده.
class ReaderPage extends StatefulWidget {
  const ReaderPage({super.key, required this.book});

  final Book book;

  @override
  State<ReaderPage> createState() => _ReaderPageState();
}

class _ReaderPageState extends State<ReaderPage> {
  final EpubController _controller = EpubController();

  late Book _book;
  List<EpubChapter> _chapters = [];
  EpubLocation? _location;
  bool _epubLoaded = false;
  String? _loadError;

  // وضعیت پنل دیکشنری
  String? _selectedText;
  String? _selectedCfi;
  DictionaryLookup? _lookup;
  bool _lookingUp = false;
  SavedWord? _savedWord;
  String _sentence = '';

  Timer? _saveTimer;

  @override
  void initState() {
    super.initState();
    _book = widget.book;
  }

  @override
  void dispose() {
    _saveTimer?.cancel();
    super.dispose();
  }

  // ------------------------------------------------------- selection ----

  Future<void> _onTextSelected(EpubTextSelection selection) async {
    final text = selection.selectedText.trim();
    if (text.isEmpty) return;
    setState(() {
      _selectedText = text;
      _selectedCfi = selection.selectionCfi;
      _lookup = null;
      _lookingUp = true;
      _savedWord = null;
      _sentence = '';
    });
    final state = context.read<AppState>();
    final lookup = await state.dictionary.lookup(text);
    if (!mounted || _selectedText != text) return;
    setState(() {
      _lookup = lookup;
      _lookingUp = false;
      _savedWord = state.findWord(_book.id, lookup.query);
    });
    // جملهٔ دربرگیرندهٔ انتخاب را از متن صفحهٔ جاری استخراج کن
    try {
      final res = await _controller.extractCurrentPageText();
      final sentence = extractSentence(res.text ?? '', text);
      if (mounted && _selectedText == text) {
        setState(() => _sentence = sentence);
      }
    } catch (_) {
      if (mounted && _selectedText == text) {
        setState(() => _sentence = text);
      }
    }
  }

  void _onDeselection() {
    if (!mounted) return;
    setState(() {
      _selectedText = null;
      _selectedCfi = null;
      _lookup = null;
      _savedWord = null;
      _sentence = '';
    });
  }

  void _closePanel() {
    _controller.clearSelection();
    _onDeselection();
  }

  void _onAnnotationClicked(String cfiRange, Map<String, dynamic>? rect) {
    final state = context.read<AppState>();
    SavedWord? word;
    for (final w in state.wordsForBook(_book.id)) {
      if (w.cfi == cfiRange) {
        word = w;
        break;
      }
    }
    if (word == null) return;
    final saved = word;
    setState(() {
      _selectedText = saved.term;
      _selectedCfi = cfiRange;
      _savedWord = saved;
      _sentence = saved.sentence;
      _lookup = null;
      _lookingUp = true;
    });
    state.dictionary.lookup(saved.term).then((lookup) {
      if (mounted && _selectedCfi == cfiRange) {
        setState(() {
          _lookup = lookup;
          _lookingUp = false;
        });
      }
    });
  }

  Future<void> _toggleSave() async {
    final state = context.read<AppState>();
    final messenger = ScaffoldMessenger.of(context);
    final existing = _savedWord;
    if (existing != null) {
      await state.deleteWord(existing.id);
      final cfi = existing.cfi;
      if (cfi != null && cfi.isNotEmpty) {
        _controller.removeHighlight(cfi: cfi);
      }
      if (mounted) setState(() => _savedWord = null);
      messenger.showSnackBar(
        const SnackBar(content: Text('از لایتنر حذف شد')),
      );
      return;
    }
    final text = _selectedText;
    if (text == null) return;
    final meaning =
        _lookup?.entries.map((e) => e.meaning).join('؛ ') ?? '';
    final saved = await state.addWord(
      bookId: _book.id,
      term: text,
      meaning: meaning,
      sentence: _sentence.isEmpty ? text : _sentence,
      cfi: _selectedCfi,
    );
    final cfi = _selectedCfi;
    if (cfi != null && cfi.isNotEmpty) {
      _controller.addHighlight(cfi: cfi, color: AppColors.accent, opacity: 0.35);
    }
    if (mounted) setState(() => _savedWord = saved);
    messenger.showSnackBar(
      const SnackBar(content: Text('به لایتنر اضافه شد ✓')),
    );
  }

  void _copySelection() {
    final text = _selectedText;
    if (text == null) return;
    Clipboard.setData(ClipboardData(text: text));
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('کپی شد')),
    );
  }

  Future<void> _speakSelection() async {
    final text = _selectedText;
    if (text == null) return;
    final ok = await context.read<AppState>().tts.speak(text);
    if (!ok && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('موتور گفتار انگلیسی روی دستگاه در دسترس نیست'),
        ),
      );
    }
  }

  // ---------------------------------------------------------- loading ----

  void _onEpubLoaded() {
    if (!mounted) return;
    setState(() => _epubLoaded = true);
    final state = context.read<AppState>();
    for (final w in state.wordsForBook(_book.id)) {
      final cfi = w.cfi;
      if (cfi != null && cfi.isNotEmpty) {
        _controller.addHighlight(cfi: cfi, color: AppColors.accent, opacity: 0.35);
      }
    }
  }

  void _onRelocated(EpubLocation location) {
    if (!mounted) return;
    setState(() => _location = location);
    _saveTimer?.cancel();
    _saveTimer = Timer(const Duration(milliseconds: 600), () async {
      if (!mounted) return;
      final state = context.read<AppState>();
      await state.updateBookProgress(
        _book.id,
        cfi: location.startCfi,
        progress: location.progress,
      );
      _book = _book.copyWith(
        lastCfi: location.startCfi,
        progress: location.progress,
      );
    });
  }

  void _onLocationsGenerated(String locations) {
    if (!mounted) return;
    context.read<AppState>().saveBookLocations(_book.id, locations);
  }

  // ----------------------------------------------------------- sheets ----

  Future<void> _openSearch() async {
    final cfi = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => BookSearchSheet(
        onSearch: (q) => _controller.search(query: q),
      ),
    );
    if (cfi != null && cfi.isNotEmpty && mounted) {
      _controller.display(cfi: cfi);
    }
  }

  Future<void> _openDisplaySettings() async {
    final state = context.read<AppState>();
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => ReaderSettingsSheet(
        fontSize: state.settings.readerFontSize.toDouble(),
        themeName: state.settings.readerTheme,
        flowName: state.settings.readerFlow,
        onFontSize: (v) async {
          await _controller.setFontSize(fontSize: v);
          await state.setSetting('readerFontSize', v.round());
        },
        onTheme: (name) async {
          await _controller.updateTheme(theme: readerTheme(name));
          await state.setSetting('readerTheme', name);
        },
        onFlow: (name) async {
          await _controller.setFlow(
            flow: name == 'scrolled' ? EpubFlow.scrolled : EpubFlow.paginated,
          );
          await state.setSetting('readerFlow', name);
        },
      ),
    );
  }

  // ------------------------------------------------------------ build ----

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final settings = state.settings;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final panelVisible = _selectedText != null;

    return Scaffold(
      appBar: AppBar(
        title: Text(
          _book.title,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontSize: 16),
        ),
        actions: [
          IconButton(
            tooltip: 'جستجو در کتاب',
            icon: const Icon(Icons.search),
            onPressed: _epubLoaded ? _openSearch : null,
          ),
          IconButton(
            tooltip: 'تنظیمات نمایش',
            icon: const Icon(Icons.text_fields),
            onPressed: _epubLoaded ? _openDisplaySettings : null,
          ),
          Builder(
            builder: (ctx) => IconButton(
              tooltip: 'فصل‌ها',
              icon: const Icon(Icons.list),
              onPressed: () => Scaffold.of(ctx).openEndDrawer(),
            ),
          ),
        ],
      ),
      endDrawer: Drawer(
        child: SafeArea(
          child: Column(
            children: [
              DrawerHeader(
                decoration: const BoxDecoration(color: AppColors.primary),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    Text(
                      _book.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        height: 1.5,
                      ),
                    ),
                    if (_book.author.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        _book.author,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                            color: Colors.white70, fontSize: 12),
                      ),
                    ],
                  ],
                ),
              ),
              Expanded(
                child: _chapters.isEmpty
                    ? Center(
                        child: Text(
                          'فهرست فصل‌ها در دسترس نیست',
                          style: TextStyle(color: Colors.grey.shade500),
                        ),
                      )
                    : ListView(
                        padding: EdgeInsets.zero,
                        children: _chapterTiles(_chapters, 0),
                      ),
              ),
            ],
          ),
        ),
      ),
      body: SafeArea(
        child: Stack(
          children: [
            Column(
              children: [
                Expanded(
                  child: _loadError != null
                      ? _LoadErrorView(message: _loadError!)
                      : EpubViewer(
                          epubController: _controller,
                          epubSource: EpubSource.fromFile(File(_book.filePath)),
                          initialCfi: _book.lastCfi,
                          initialLocations: _book.locations,
                          displaySettings: EpubDisplaySettings(
                            fontSize: settings.readerFontSize,
                            flow: settings.readerFlow == 'scrolled'
                                ? EpubFlow.scrolled
                                : EpubFlow.paginated,
                            snap: true,
                            allowScriptedContent: false,
                            theme: readerTheme(settings.readerTheme),
                          ),
                          suppressNativeContextMenu: true,
                          onEpubLoaded: _onEpubLoaded,
                          onChaptersLoaded: (chapters) {
                            if (mounted) setState(() => _chapters = chapters);
                          },
                          onRelocated: _onRelocated,
                          onTextSelected: _onTextSelected,
                          onDeselection: _onDeselection,
                          onAnnotationClicked: _onAnnotationClicked,
                          onLocationsGenerated: _onLocationsGenerated,
                          onLoadError: (e) {
                            if (mounted) setState(() => _loadError = e.message);
                          },
                        ),
                ),
                _bottomBar(isDark),
              ],
            ),
            if (panelVisible)
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                child: TweenAnimationBuilder<double>(
                  tween: Tween(begin: 1.0, end: 0.0),
                  duration: const Duration(milliseconds: 220),
                  curve: Curves.easeOutCubic,
                  builder: (context, value, child) => Transform.translate(
                    offset: Offset(0, value * 280),
                    child: child,
                  ),
                  child: DictionarySheet(
                    term: _selectedText!,
                    lookup: _lookup,
                    loading: _lookingUp,
                    saved: _savedWord,
                    sentence: _sentence,
                    onClose: _closePanel,
                    onToggleSave: _toggleSave,
                    onCopy: _copySelection,
                    onSpeak: _speakSelection,
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }

  List<Widget> _chapterTiles(List<EpubChapter> chapters, int depth) {
    final tiles = <Widget>[];
    for (final c in chapters) {
      final title = c.title.trim().isEmpty ? 'بدون عنوان' : c.title.trim();
      tiles.add(ListTile(
        dense: true,
        contentPadding:
            EdgeInsetsDirectional.only(start: 16.0 + depth * 16.0, end: 16),
        title: Text(
          title,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontSize: 13.5, height: 1.5),
        ),
        onTap: () {
          _controller.display(cfi: c.href);
          Navigator.pop(context);
        },
      ));
      if (c.subitems.isNotEmpty) {
        tiles.addAll(_chapterTiles(c.subitems, depth + 1));
      }
    }
    return tiles;
  }

  Widget _bottomBar(bool isDark) {
    final loc = _location;
    final progress = loc?.progress ?? _book.progress;
    final String pageText;
    if (loc?.chapterPage != null && loc?.chapterTotalPages != null) {
      pageText =
          'صفحه ${faDigits(loc!.chapterPage)} از ${faDigits(loc.chapterTotalPages)} • ${faDigits((progress * 100).round())}٪';
    } else {
      pageText = 'پیشرفت ${faDigits((progress * 100).round())}٪';
    }
    return Container(
      color: isDark ? const Color(0xFF1C232C) : Colors.white,
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      child: Directionality(
        textDirection: TextDirection.ltr,
        child: Row(
          children: [
            IconButton(
              tooltip: 'صفحهٔ قبل',
              onPressed: _epubLoaded ? () => _controller.prev() : null,
              icon: const Icon(Icons.chevron_left),
            ),
            Expanded(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(4),
                    child: LinearProgressIndicator(
                      value: progress.clamp(0.0, 1.0).toDouble(),
                      minHeight: 5,
                      backgroundColor: Colors.grey.shade300,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    pageText,
                    style:
                        TextStyle(fontSize: 11, color: Colors.grey.shade600),
                  ),
                ],
              ),
            ),
            IconButton(
              tooltip: 'صفحهٔ بعد',
              onPressed: _epubLoaded ? () => _controller.next() : null,
              icon: const Icon(Icons.chevron_right),
            ),
          ],
        ),
      ),
    );
  }
}

class _LoadErrorView extends StatelessWidget {
  const _LoadErrorView({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.menu_book_outlined,
                size: 64, color: AppColors.red),
            const SizedBox(height: 16),
            const Text(
              'کتاب باز نشد',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 10),
            Text(
              message,
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 12.5, color: Colors.grey.shade600),
            ),
          ],
        ),
      ),
    );
  }
}
