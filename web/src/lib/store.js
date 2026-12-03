import { loadSettings, setSetting, DEFAULT_SETTINGS } from './db.js';
import { configure } from './fsrs.js';
import { configureTts } from './tts.js';

export const store = {
  settings: { ...DEFAULT_SETTINGS },
  dictReady: false,
  dictCount: 0,
  dictIdiomCount: 0,
  installPrompt: null,
};

export async function initStore() {
  store.settings = await loadSettings();
  configure(store.settings.desiredRetention);
  configureTts(store.settings);
}

export async function updateSetting(key, value) {
  await setSetting(key, value);
  store.settings[key] = value;
  if (key === 'desiredRetention') configure(value);
  if (key === 'ttsEnabled' || key === 'speechRate') configureTts(store.settings);
}

export function navigate(path) {
  window.location.hash = path;
}
