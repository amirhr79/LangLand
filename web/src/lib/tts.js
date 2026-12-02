let enabled = true;
let rate = 0.45;

export function configureTts({ ttsEnabled, speechRate }) {
  enabled = ttsEnabled;
  rate = speechRate;
}

export function ttsAvailable() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speak(text) {
  if (!enabled || !ttsAvailable() || !text) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = Math.max(0.3, Math.min(1.2, rate + 0.35));
    const voices = window.speechSynthesis.getVoices();
    const english = voices.find((v) => /^en([-_]|$)/i.test(v.lang));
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
