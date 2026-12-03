let enabled = true;
let rate = 0.45;

export function configureTts({ ttsEnabled, speechRate }) {
  enabled = ttsEnabled;
  rate = speechRate;
}

export function ttsAvailable() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/**
 * صدای انگلیسی را انتخاب می‌کند و صدای محلی (localService) را ترجیح می‌دهد،
 * چون صداهای غیرمحلی ممکن است متن را برای پردازش به سرور بفرستند و آفلاین کار نکنند.
 * ترتیب: محلی en-US → محلی en-* → هر en-US → هر en-*.
 */
export function pickEnglishVoice(voices = []) {
  const en = voices.filter((v) => /^en([-_]|$)/i.test(v.lang || ''));
  const us = (v) => /^en[-_]us$/i.test(v.lang || '');
  return en.find((v) => v.localService && us(v))
    || en.find((v) => v.localService)
    || en.find(us)
    || en[0]
    || null;
}

export function speak(text) {
  if (!enabled || !ttsAvailable() || !text) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = Math.max(0.3, Math.min(1.2, rate + 0.35));
    const english = pickEnglishVoice(window.speechSynthesis.getVoices());
    if (english) utterance.voice = english;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function stopTts() {
  if (ttsAvailable()) window.speechSynthesis.cancel();
}
