import 'dart:io';

import 'package:flutter/material.dart';

import '../../../core/models/book.dart';
import '../../../core/utils/text_utils.dart';

/// کارت کتاب در کتابخانه: جلد (یا جلد جایگزین)، عنوان، نویسنده و درصد پیشرفت.
class BookCard extends StatelessWidget {
  const BookCard({
    super.key,
    required this.book,
    required this.onTap,
    required this.onDelete,
  });

  final Book book;
  final VoidCallback onTap;
  final VoidCallback onDelete;

  @override
  Widget build(BuildContext context) {
    final cover = book.coverPath;
    final hasCover = cover != null && File(cover).existsSync();
    return InkWell(
      onTap: onTap,
      onLongPress: onDelete,
      borderRadius: BorderRadius.circular(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Stack(
              children: [
                Positioned.fill(
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(14),
                    child: hasCover
                        ? Image.file(
                            File(cover!),
                            fit: BoxFit.cover,
                            errorBuilder: (_, __, ___) =>
                                _FallbackCover(book: book),
                          )
                        : _FallbackCover(book: book),
                  ),
                ),
                if (book.progress > 0)
                  Positioned(
                    right: 8,
                    bottom: 8,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.55),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(
                        '${faDigits((book.progress * 100).round())}٪',
                        style: const TextStyle(
                            color: Colors.white,
                            fontSize: 11,
                            fontWeight: FontWeight.w500),
                      ),
                    ),
                  ),
                Positioned(
                  left: 6,
                  top: 6,
                  child: PopupMenuButton<String>(
                    tooltip: 'گزینه‌های کتاب',
                    padding: EdgeInsets.zero,
                    icon: Container(
                      padding: const EdgeInsets.all(5),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.35),
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(Icons.more_vert,
                          color: Colors.white, size: 18),
                    ),
                    onSelected: (_) => onDelete(),
                    itemBuilder: (_) => [
                      const PopupMenuItem(
                        value: 'delete',
                        child: Row(
                          children: [
                            Icon(Icons.delete_outline, size: 20),
                            SizedBox(width: 8),
                            Text('حذف کتاب'),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 8),
          Text(
            book.title,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontWeight: FontWeight.w700,
              fontSize: 13.5,
              height: 1.3,
            ),
          ),
          if (book.author.isNotEmpty)
            Text(
              book.author,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 11.5, color: Colors.grey.shade600),
            ),
        ],
      ),
    );
  }
}

class _FallbackCover extends StatelessWidget {
  const _FallbackCover({required this.book});

  final Book book;

  static const _gradients = [
    [Color(0xFF3D87C4), Color(0xFF1E5A96)],
    [Color(0xFF7FA886), Color(0xFF476B50)],
    [Color(0xFFC48A3D), Color(0xFF8A5A1E)],
    [Color(0xFF9A6BC4), Color(0xFF5E3A8A)],
    [Color(0xFFC4574E), Color(0xFF7E2E28)],
    [Color(0xFF4FB0A5), Color(0xFF20655C)],
  ];

  @override
  Widget build(BuildContext context) {
    final colors = _gradients[book.title.hashCode.abs() % _gradients.length];
    return Container(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: colors,
        ),
      ),
      padding: const EdgeInsets.all(14),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const Icon(Icons.auto_stories, color: Colors.white70, size: 34),
          const SizedBox(height: 10),
          Text(
            book.title,
            textAlign: TextAlign.center,
            maxLines: 4,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              color: Colors.white,
              fontWeight: FontWeight.w700,
              fontSize: 14,
              height: 1.5,
            ),
          ),
          if (book.author.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              book.author,
              textAlign: TextAlign.center,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(color: Colors.white60, fontSize: 11),
            ),
          ],
        ],
      ),
    );
  }
}
