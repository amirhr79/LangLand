import 'dart:convert';
import 'dart:io';

import 'package:archive/archive.dart';
import 'package:path/path.dart' as p;
import 'package:xml/xml.dart';

import '../database/app_database.dart';
import '../models/book.dart';

/// وارد کردن کتاب EPUB: اعتبارسنجی، استخراج عنوان/نویسنده/جلد و کپی به حافظهٔ برنامه.
class BookService {
  BookService(this._db);

  final AppDatabase _db;

  Future<Book> importEpub(File picked) async {
    final bytes = await picked.readAsBytes();
    late final Archive archive;
    try {
      archive = ZipDecoder().decodeBytes(bytes);
    } catch (_) {
      throw const FormatException('فایل انتخاب‌شده یک EPUB معتبر نیست.');
    }

    String? readEntry(String name) {
      for (final f in archive.files) {
        if (f.name == name && f.isFile) {
          return utf8.decode(f.content as List<int>, allowMalformed: true);
        }
      }
      return null;
    }

    final containerXml = readEntry('META-INF/container.xml');
    if (containerXml == null) {
      throw const FormatException('ساختار EPUB معتبر نیست (container.xml پیدا نشد).');
    }

    String opfPath;
    try {
      final container = XmlDocument.parse(containerXml);
      final rootfiles = container.findAllElements('rootfile');
      if (rootfiles.isEmpty) {
        throw const FormatException('');
      }
      opfPath = rootfiles.first.getAttribute('full-path') ?? '';
    } catch (_) {
      throw const FormatException('ساختار EPUB معتبر نیست (container.xml).');
    }
    if (opfPath.isEmpty) {
      throw const FormatException('مسیر فایل OPF در کتاب پیدا نشد.');
    }

    final opfXml = readEntry(opfPath);
    if (opfXml == null) {
      throw const FormatException('فایل OPF کتاب پیدا نشد.');
    }

    XmlDocument opf;
    try {
      opf = XmlDocument.parse(opfXml);
    } catch (_) {
      throw const FormatException('فایل OPF کتاب قابل خواندن نیست.');
    }

    var title = '';
    final titles = opf.findAllElements('dc:title');
    if (titles.isNotEmpty) title = titles.first.innerText.trim();
    if (title.isEmpty) title = p.basenameWithoutExtension(picked.path);

    var author = '';
    final creators = opf.findAllElements('dc:creator');
    if (creators.isNotEmpty) author = creators.first.innerText.trim();

    // یافتن جلد: meta name="cover" → item، یا properties="cover-image"
    String? coverHref;
    String? coverId;
    for (final m in opf.findAllElements('meta')) {
      if (m.getAttribute('name') == 'cover') {
        coverId = m.getAttribute('content');
        break;
      }
    }
    final items = opf.findAllElements('item').toList();
    if (coverId != null) {
      for (final item in items) {
        if (item.getAttribute('id') == coverId) {
          coverHref = item.getAttribute('href');
          break;
        }
      }
    }
    if (coverHref == null) {
      for (final item in items) {
        final props = item.getAttribute('properties') ?? '';
        if (props.split(' ').contains('cover-image')) {
          coverHref = item.getAttribute('href');
          break;
        }
      }
    }
    if (coverHref == null) {
      for (final item in items) {
        final id = (item.getAttribute('id') ?? '').toLowerCase();
        final type = item.getAttribute('media-type') ?? '';
        if (id.contains('cover') && type.startsWith('image/')) {
          coverHref = item.getAttribute('href');
          break;
        }
      }
    }

    ArchiveFile? coverFile;
    if (coverHref != null && coverHref.isNotEmpty) {
      var decoded = coverHref;
      try {
        decoded = Uri.decodeFull(coverHref);
      } catch (_) {}
      final candidates = {
        p.normalize(p.join(p.dirname(opfPath), coverHref)),
        p.normalize(p.join(p.dirname(opfPath), decoded)),
      };
      for (final f in archive.files) {
        if (f.isFile && candidates.contains(f.name)) {
          coverFile = f;
          break;
        }
      }
    }

    final stamp = DateTime.now().millisecondsSinceEpoch;
    final booksDir = await AppPaths.booksDir();
    final bookFile = File(p.join(booksDir.path, 'book_$stamp.epub'));
    await bookFile.writeAsBytes(bytes, flush: true);

    String? coverPath;
    if (coverFile != null) {
      try {
        final coversDir = await AppPaths.coversDir();
        var ext = p.extension(coverFile.name);
        if (ext.isEmpty) ext = '.jpg';
        final cf = File(p.join(coversDir.path, 'book_$stamp$ext'));
        await cf.writeAsBytes(coverFile.content as List<int>, flush: true);
        coverPath = cf.path;
      } catch (_) {
        coverPath = null;
      }
    }

    final book = Book(
      id: 0,
      title: title,
      author: author,
      filePath: bookFile.path,
      coverPath: coverPath,
      addedAt: stamp,
      progress: 0,
    );
    final id = await _db.insertBook(book);
    return book.copyWith(id: id);
  }

  /// حذف فایل‌های کتاب از حافظه (واژه‌های ذخیره‌شده باقی می‌مانند).
  Future<void> deleteBookFiles(Book book) async {
    try {
      final f = File(book.filePath);
      if (await f.exists()) await f.delete();
    } catch (_) {}
    final cover = book.coverPath;
    if (cover != null) {
      try {
        final f = File(cover);
        if (await f.exists()) await f.delete();
      } catch (_) {}
    }
  }
}
