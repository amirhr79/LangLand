import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:sqflite/sqflite.dart';

/// دیکشنری آفلاین انگلیسی→فارسی.
/// فایل فشردهٔ SQLite همراه برنامه منتشر می‌شود و در اولین اجرا
/// (حدود ۹ مگابایت فشرده → ۲۹ مگابایت) در حافظهٔ خصوصی برنامه باز می‌شود.
class DictionaryDatabase {
  DictionaryDatabase._(this.db);

  final Database db;

  static const String assetPath = 'assets/dictionary.db.gz';

  /// با هر تغییر دادهٔ دیکشنری این نسخه را بالا ببرید تا استخراج دوباره انجام شود.
  static const String dataVersion = '1';

  static Future<DictionaryDatabase> open() async {
    final dir = await getApplicationDocumentsDirectory();
    final file = File(p.join(dir.path, 'dictionary.db'));
    final versionFile = File(p.join(dir.path, 'dictionary.version'));

    var needsExtract = !await file.exists();
    if (!needsExtract) {
      final stored = await versionFile.exists()
          ? (await versionFile.readAsString()).trim()
          : '';
      needsExtract = stored != dataVersion;
    }
    if (needsExtract) {
      final data = await rootBundle.load(assetPath);
      final bytes = await compute(
        _gunzip,
        data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes),
      );
      await file.writeAsBytes(bytes, flush: true);
      await versionFile.writeAsString(dataVersion, flush: true);
    }
    final database = await openDatabase(file.path, readOnly: true);
    return DictionaryDatabase._(database);
  }

  /// جستجوی دقیق یک واژه/عبارت نرمال‌شده.
  Future<String?> exact(String term) async {
    final rows = await db.query(
      'entries',
      columns: ['meaning'],
      where: 'term = ?',
      whereArgs: [term],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    return rows.first['meaning'] as String?;
  }

  Future<int> entryCount() async {
    final rows = await db.rawQuery('SELECT COUNT(*) AS c FROM entries');
    return (rows.first['c'] as int?) ?? 0;
  }
}

Uint8List _gunzip(Uint8List data) => Uint8List.fromList(gzip.decode(data));
