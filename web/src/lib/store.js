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

function applyAppTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f4f6f8' : '#15181d');
}

export async function initStore() {
  store.settings = await loadSettings();
  applyAppTheme(store.settings.appTheme);
  configure(store.settings.desiredRetention);
  configureTts(store.settings);
}

export async function updateSetting(key, value) {
  await setSetting(key, value);
  store.settings[key] = value;
  if (key === 'appTheme') applyAppTheme(value);
  if (key === 'desiredRetention') configure(value);
  if (key === 'ttsEnabled' || key === 'speechRate') configureTts(store.settings);
}

export function navigate(path) {
  window.location.hash = path;
}
