/// تنظیمات برنامه (در جدول settings ذخیره می‌شود).
class AppSettings {
  const AppSettings({
    this.readerFontSize = 18,
    this.readerTheme = 'sepia',
    this.readerFlow = 'paginated',
    this.desiredRetention = 0.9,
    this.ttsEnabled = true,
    this.speechRate = 0.45,
  });

  final int readerFontSize;
  final String readerTheme; // light | sepia | dark
  final String readerFlow; // paginated | scrolled
  final double desiredRetention;
  final bool ttsEnabled;
  final double speechRate;

  static const defaults = AppSettings();

  static AppSettings fromMap(Map<String, String> m) {
    return AppSettings(
      readerFontSize:
          int.tryParse(m['readerFontSize'] ?? '') ?? defaults.readerFontSize,
      readerTheme: m['readerTheme'] ?? defaults.readerTheme,
      readerFlow: m['readerFlow'] ?? defaults.readerFlow,
      desiredRetention:
          double.tryParse(m['desiredRetention'] ?? '') ?? defaults.desiredRetention,
      ttsEnabled: (m['ttsEnabled'] ?? 'true') == 'true',
      speechRate: double.tryParse(m['speechRate'] ?? '') ?? defaults.speechRate,
    );
  }

  AppSettings copyWith({
    int? readerFontSize,
    String? readerTheme,
    String? readerFlow,
    double? desiredRetention,
    bool? ttsEnabled,
    double? speechRate,
  }) =>
      AppSettings(
        readerFontSize: readerFontSize ?? this.readerFontSize,
        readerTheme: readerTheme ?? this.readerTheme,
        readerFlow: readerFlow ?? this.readerFlow,
        desiredRetention: desiredRetention ?? this.desiredRetention,
        ttsEnabled: ttsEnabled ?? this.ttsEnabled,
        speechRate: speechRate ?? this.speechRate,
      );
}
