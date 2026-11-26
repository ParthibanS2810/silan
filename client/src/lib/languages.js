// Language + Tamil register metadata shared by the workspace rail, composer and useVoice.

export const LANGUAGES = [
  { value: 'auto', label: 'Auto', hint: 'Match whatever I speak', code: null },
  { value: 'en', label: 'English', hint: 'English', code: 'en-IN' },
  { value: 'ta', label: 'Tamil', hint: 'தமிழ்', code: 'ta-IN' },
  { value: 'hi', label: 'Hindi', hint: 'हिन्दी', code: 'hi-IN' },
  { value: 'ml', label: 'Malayalam', hint: 'മലയാളം', code: 'ml-IN' },
  { value: 'te', label: 'Telugu', hint: 'తెలుగు', code: 'te-IN' },
];

export const AUTO_LANGUAGE_CODE = 'en-IN';

/** Neural TTS voices served by /api/tts (Microsoft Edge voices, no API key). */
export const TTS_PERSONAS = [
  { value: 'female', label: 'Pallavi / Neerja', hint: 'Warm female neural voice' },
  { value: 'male', label: 'Valluvar / Prabhat', hint: 'Calm male neural voice' },
];

/**
 * Languages task titles/descriptions/schedule labels are STORED in. Deliberately
 * smaller than the reply list: data should stay clean, not conversational.
 */
export const TASK_LANGUAGES = [
  { value: 'en', label: 'English', hint: 'Clean stored tasks (default)' },
  { value: 'ta', label: 'Tamil', hint: 'தமிழ் — standard written Tamil' },
  { value: 'te', label: 'Telugu', hint: 'తెలుగు — standard written Telugu' },
];

export const TAMIL_STYLES = [
  { value: 'colloquial', label: 'Local Chennai Slang', hint: 'பேச்சுத் தமிழ்' },
  { value: 'madurai', label: 'Madurai Slang', hint: 'மதுரை வழக்கு' },
  { value: 'tanglish', label: 'Tanglish', hint: 'Tamil + English tech mix' },
  { value: 'formal', label: 'Formal Tamil', hint: 'செந்தமிழ்' },
  { value: 'classical', label: 'Deep Classical Tamil', hint: 'தூய தமிழ்' },
];

const LANGUAGE_VALUES = new Set(LANGUAGES.map((item) => item.value));
const STYLE_VALUES = new Set(TAMIL_STYLES.map((item) => item.value));
const TASK_LANGUAGE_VALUES = new Set(TASK_LANGUAGES.map((item) => item.value));

export function normalizeLanguage(value) {
  return LANGUAGE_VALUES.has(value) ? value : 'auto';
}

export function normalizeTamilStyle(value) {
  return STYLE_VALUES.has(value) ? value : 'colloquial';
}

export function normalizeTaskLanguage(value) {
  return TASK_LANGUAGE_VALUES.has(value) ? value : 'en';
}

export function normalizeTtsPersona(value) {
  return value === 'male' ? 'male' : 'female';
}

export function loadTtsPersona() {
  return normalizeTtsPersona(read('silan.ttsPersona', 'female'));
}

export function saveTtsPersona(value) {
  write('silan.ttsPersona', normalizeTtsPersona(value));
}

export function languageLabel(value) {
  return LANGUAGES.find((item) => item.value === value)?.label ?? 'Auto';
}

export function tamilStyleLabel(value) {
  return TAMIL_STYLES.find((item) => item.value === value)?.label ?? 'Local Chennai Slang';
}

export function taskLanguageLabel(value) {
  return TASK_LANGUAGES.find((item) => item.value === value)?.label ?? 'English';
}

/** BCP-47 tag for SpeechRecognition / voice matching. */
export function languageCode(value) {
  const meta = LANGUAGES.find((item) => item.value === value);
  if (meta?.code) return meta.code;
  if (typeof navigator !== 'undefined' && navigator.language) return navigator.language;
  return AUTO_LANGUAGE_CODE;
}

/** The Tamil register only applies when Tamil is selected or auto-detected. */
export function needsTamilStyle(value) {
  return value === 'ta' || value === 'auto';
}

function read(key, fallback) {
  try {
    const stored = window.localStorage.getItem(key);
    return stored === null ? fallback : stored;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Private-mode Safari can refuse storage; preferences just won't persist.
  }
}

/* Reply language — governs only what the agent says back. */
export function loadReplyLanguage() {
  // `silan.language` is the pre-Stage-6 key; read it as a fallback once.
  return normalizeLanguage(read('silan.replyLanguage', read('silan.language', 'auto')));
}

export function saveReplyLanguage(value) {
  const language = normalizeLanguage(value);
  write('silan.replyLanguage', language);
  write('silan.language', language);
}

export const loadLanguage = loadReplyLanguage;
export const saveLanguage = saveReplyLanguage;

/* Task language — governs task titles, descriptions and schedule labels. */
export function loadTaskLanguage() {
  return normalizeTaskLanguage(read('silan.taskLanguage', 'en'));
}

export function saveTaskLanguage(value) {
  write('silan.taskLanguage', normalizeTaskLanguage(value));
}

export function loadTamilStyle() {
  return normalizeTamilStyle(read('silan.tamilStyle', 'colloquial'));
}

export function saveTamilStyle(value) {
  write('silan.tamilStyle', normalizeTamilStyle(value));
}
