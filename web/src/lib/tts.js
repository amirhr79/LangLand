let enabled = true;
let rate = 0.45;

export function configureTts({ ttsEnabled, speechRate }) {
  enabled = ttsEnabled;
  rate = speechRate;
}

export function ttsAvailable() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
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
    const preferred = voices.find((v) => v.lang.replace('_', '-').toLowerCase().startsWith(prefix));
    if (preferred) utterance.voice = preferred;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function stopTts() {
  if (ttsAvailable()) window.speechSynthesis.cancel();
}
