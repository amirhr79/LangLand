import 'package:flutter/material.dart';
import 'package:flutter_epub_viewer/flutter_epub_viewer.dart';

/// پالت رنگی برنامه — الهام‌گرفته از طرح‌های مرجع (آبی، سبز لایتنر، صورتی هایلایت).
class AppColors {
  static const Color primary = Color(0xFF3D87C4);
  static const Color primaryDeep = Color(0xFF1E5A96);
  static const Color accent = Color(0xFFE91E63); // هایلایت واژه‌های ذخیره‌شده
  static const Color green = Color(0xFF7FA886);
  static const Color amber = Color(0xFFE8A33D);
  static const Color red = Color(0xFFD9534F);
  static const Color ink = Color(0xFF22303C);
  static const Color paper = Color(0xFFFBF0D9);
  static const Color paperInk = Color(0xFF3B2F2F);
}

ThemeData buildLightTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: AppColors.primary,
    brightness: Brightness.light,
  );
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: const Color(0xFFF3F5F8),
    fontFamily: 'Vazirmatn',
    appBarTheme: const AppBarTheme(
      backgroundColor: AppColors.primary,
      foregroundColor: Colors.white,
      elevation: 0,
      centerTitle: false,
      titleTextStyle: TextStyle(
        fontFamily: 'Vazirmatn',
        fontSize: 18,
        fontWeight: FontWeight.w700,
        color: Colors.white,
      ),
    ),
    snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: Colors.grey.shade300),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: Colors.grey.shade300),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: AppColors.primary, width: 1.6),
      ),
    ),
  );
}

ThemeData buildDarkTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: AppColors.primary,
    brightness: Brightness.dark,
  );
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: const Color(0xFF12161C),
    fontFamily: 'Vazirmatn',
    appBarTheme: const AppBarTheme(
      backgroundColor: AppColors.primaryDeep,
      foregroundColor: Colors.white,
      elevation: 0,
      centerTitle: false,
      titleTextStyle: TextStyle(
        fontFamily: 'Vazirmatn',
        fontSize: 18,
        fontWeight: FontWeight.w700,
        color: Colors.white,
      ),
    ),
    snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: Colors.grey.shade700),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: Colors.grey.shade700),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: AppColors.primary, width: 1.6),
      ),
    ),
  );
}

String colorToHex(Color c) {
  final v = c.toARGB();
  return '#${v.toRadixString(16).padLeft(8, '0').substring(2)}';
}

/// تم‌های کتاب‌خوان: روشن / کاغذی (سپیا) / تاریک.
/// رنگ پس‌زمینه هم در customCss می‌آید تا هنگام تعویض زندهٔ تم،
/// محتوای epub.js نیز هم‌رنگ شود.
EpubTheme readerTheme(String name) {
  switch (name) {
    case 'light':
      return _theme(const Color(0xFFFFFFFF), const Color(0xFF1A1A1A));
    case 'dark':
      return _theme(const Color(0xFF121212), const Color(0xFFDDDDDD));
    case 'sepia':
    default:
      return _theme(AppColors.paper, AppColors.paperInk);
  }
}

EpubTheme _theme(Color bg, Color fg) {
  return EpubTheme.custom(
    backgroundDecoration: BoxDecoration(color: bg),
    foregroundColor: fg,
    customCss: {
      'body': {
        'background-color': colorToHex(bg),
        'color': colorToHex(fg),
      },
      'p': {
        'font-family': 'Georgia, "Times New Roman", serif',
        'line-height': '1.7',
      },
    },
  );
}
