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

export function speak(text, lang = 'en-US') {
  if (!enabled || !ttsAvailable() || !text) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = Math.max(0.3, Math.min(1.2, rate + 0.35));
    const voices = window.speechSynthesis.getVoices();
    const prefix = lang.slice(0, 2).toLowerCase();
    const picked = prefix === 'en'
      ? pickEnglishVoice(voices)
      : (voices.find((v) => v.lang.replace('_', '-').toLowerCase().startsWith(prefix)) ?? null);
    if (picked) utterance.voice = picked;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function stopTts() {
  if (ttsAvailable()) window.speechSynthesis.cancel();
}
