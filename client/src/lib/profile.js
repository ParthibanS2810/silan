// Per-browser workspace identity + optional BYOK credentials.
// Everything here lives in localStorage only; the server sees it as headers.
const PROFILE_KEY = 'silan.profileId';
const NAME_KEY = 'silan.userName';
const GITHUB_KEY = 'silan.githubPat';
const GEMINI_KEY = 'silan.geminiKey';

function read(key, fallback = '') {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    // private-mode Safari: identity just won't persist
  }
}

export function createProfileId() {
  return `user_${Math.random().toString(36).slice(2, 10)}`;
}

export function getProfileId() {
  const existing = read(PROFILE_KEY);
  if (existing) return existing;
  const fresh = createProfileId();
  write(PROFILE_KEY, fresh);
  return fresh;
}

export function setProfileId(id) {
  write(PROFILE_KEY, id);
}

export function getUserName() {
  return read(NAME_KEY) || (getProfileId() === 'owner' ? 'Owner Workspace' : 'Guest Workspace');
}

export function setUserName(name) {
  write(NAME_KEY, String(name ?? '').trim());
}

export function getGithubPat() {
  return read(GITHUB_KEY);
}

export function setGithubPat(token) {
  write(GITHUB_KEY, String(token ?? '').trim());
}

export function getGeminiKey() {
  return read(GEMINI_KEY);
}

export function setGeminiKey(key) {
  write(GEMINI_KEY, String(key ?? '').trim());
}

/** BYOK + identity headers attached to every backend call. */
export function profileHeaders() {
  const headers = { 'X-Silan-Profile': getProfileId() };
  const gemini = getGeminiKey();
  const github = getGithubPat();
  if (gemini) headers['X-Gemini-Key'] = gemini;
  if (github) headers['X-Github-Pat'] = github;
  return headers;
}

export function switchToOwner() {
  setProfileId('owner');
}

export function resetWorkspace() {
  setProfileId(createProfileId());
  setUserName('');
}
