import 'package:flutter_tts/flutter_tts.dart';

/// تلفظ انگلیسی با موتور گفتار خود دستگاه (آفلاین، بدون اینترنت).
class TtsService {
  final FlutterTts _tts = FlutterTts();

  bool enabled = true;
  double rate = 0.45;
  bool _ready = false;

  Future<void> init() async {
    try {
      await _tts.setLanguage('en-US');
      await _tts.setSpeechRate(rate);
      await _tts.setPitch(1.0);
      _ready = true;
    } catch (_) {
      _ready = false;
    }
  }

  /// تلفظ متن؛ در صورت نبود موتور گفتار، false برمی‌گرداند.
  Future<bool> speak(String text) async {
    if (!enabled || text.trim().isEmpty) return false;
    try {
      if (!_ready) await init();
      await _tts.stop();
      final result = await _tts.speak(text.trim());
      return result == 1;
    } catch (_) {
      return false;
    }
  }

  Future<void> setRate(double value) async {
    rate = value;
    try {
      await _tts.setSpeechRate(value);
    } catch (_) {}
  }

  Future<void> stop() async {
    try {
      await _tts.stop();
    } catch (_) {}
  }
}
