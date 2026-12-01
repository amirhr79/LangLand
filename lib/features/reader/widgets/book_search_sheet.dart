import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_epub_viewer/flutter_epub_viewer.dart';

/// جستجو در متن کتاب؛ نتیجهٔ انتخاب‌شده (CFI) را با pop برمی‌گرداند.
class BookSearchSheet extends StatefulWidget {
  const BookSearchSheet({super.key, required this.onSearch});

  final Future<List<EpubSearchResult>> Function(String query) onSearch;

  @override
  State<BookSearchSheet> createState() => _BookSearchSheetState();
}

class _BookSearchSheetState extends State<BookSearchSheet> {
  final _controller = TextEditingController();
  Timer? _debounce;
  List<EpubSearchResult> _results = [];
  bool _searching = false;
  String? _error;

  @override
  void dispose() {
    _debounce?.cancel();
    _controller.dispose();
    super.dispose();
  }

  void _onChanged(String query) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 450), () => _search(query));
  }

  Future<void> _search(String query) async {
    final q = query.trim();
    if (q.length < 2) {
      setState(() {
        _results = [];
        _error = null;
      });
      return;
    }
    setState(() {
      _searching = true;
      _error = null;
    });
    try {
      final results = await widget.onSearch(q);
      if (!mounted) return;
      setState(() {
        _results = results;
        _searching = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _searching = false;
        _error = 'جستجو ناموفق بود؛ دوباره تلاش کنید.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final height = MediaQuery.of(context).size.height;
    return SizedBox(
      height: height * 0.7,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: Column(
            children: [
              Container(
                width: 42,
                height: 4,
                decoration: BoxDecoration(
                  color: Colors.grey.shade400,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _controller,
                autofocus: true,
                textDirection: TextDirection.ltr,
                textInputAction: TextInputAction.search,
                decoration: InputDecoration(
                  hintText: 'جستجو در کتاب…',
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
              const SizedBox(height: 8),
              if (_searching) const LinearProgressIndicator(minHeight: 2),
              Expanded(
                child: _error != null
                    ? Center(child: Text(_error!))
                    : _results.isEmpty
                        ? Center(
                            child: Text(
                              'واژه‌ای را جستجو کنید',
                              style: TextStyle(color: Colors.grey.shade500),
                            ),
                          )
                        : ListView.separated(
                            itemCount: _results.length,
                            separatorBuilder: (_, __) =>
                                const Divider(height: 1),
                            itemBuilder: (context, i) {
                              final r = _results[i];
                              return ListTile(
                                dense: true,
                                title: Text(
                                  r.excerpt,
                                  textDirection: TextDirection.ltr,
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                      fontSize: 13, height: 1.5),
                                ),
                                leading: const Icon(Icons.article_outlined,
                                    size: 20),
                                onTap: () => Navigator.pop(context, r.cfi),
                              );
                            },
                          ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
