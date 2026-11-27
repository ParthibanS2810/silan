// Thin fetch layer over the Express backend.
//
// Local dev and same-origin hosting use relative /api/... paths (Vite proxies
// them to :5000). For the split deployment — Cloudflare Pages frontend + Node
// backend — set VITE_API_BASE_URL at build time and every call is prefixed.
import { profileHeaders } from './profile.js';

export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
export const apiUrl = (path) => `${API_BASE}${path}`;

export class ApiError extends Error {
  constructor(message, status, code, detail) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

async function request(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch(apiUrl(path), {
    method,
    headers: {
      ...profileHeaders(),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });

  const raw = await response.text();
  let data = null;
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      data = { error: raw.slice(0, 300) };
    }
  }

  if (!response.ok) {
    throw new ApiError(
      data?.error ?? `Request failed with ${response.status}`,
      response.status,
      data?.code,
      data?.detail,
    );
  }
  return data;
}

export const api = {
  health: () => request('/api/health'),

  listTasks: (status = 'all') => request(`/api/tasks?status=${encodeURIComponent(status)}`),
  createTask: (payload) => request('/api/tasks', { method: 'POST', body: payload }),
  updateTask: (id, changes) => request(`/api/tasks/${id}`, { method: 'PATCH', body: changes }),
  completeTask: (id) => request(`/api/tasks/${id}/complete`, { method: 'POST' }),
  deleteTask: (id) => request(`/api/tasks/${id}`, { method: 'DELETE' }),

  getSchedule: (date) => request(`/api/schedule${date ? `?date=${encodeURIComponent(date)}` : ''}`),
  icsUrl: (date) =>
    apiUrl(`/api/schedule/export.ics${date ? `?date=${encodeURIComponent(date)}` : ''}`),

  logs: (limit = 50) => request(`/api/logs?limit=${limit}`),

  githubImport: (repo) => request('/api/integrations/github/import', { method: 'POST', body: { repo } }),

  integrations: () => request('/api/integrations'),
  saveEmailIntegration: (payload) =>
    request('/api/integrations/email', { method: 'POST', body: payload }),
  saveGithubIntegration: (payload) =>
    request('/api/integrations/github', { method: 'POST', body: payload }),

  meetings: () => request('/api/meetings'),
  addMeeting: (payload) => request('/api/meetings', { method: 'POST', body: payload }),

  watchdog: () => request('/api/agent/watchdog'),

  /**
   * One agent turn. Intentionally has NO retry logic anywhere in the client:
   * the backend executes tools (createTask, ...) while handling the request, so
   * a silent retry could duplicate the user's tasks. Callers must surface
   * failures to the user instead.
   */
  chat: (message, { language, replyLanguage, tamilStyle = 'colloquial', taskLanguage = 'en' } = {}) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120_000);
    return request('/api/agent/chat', {
      method: 'POST',
      body: {
        message,
        // Reply language and task language are independent by design.
        replyLanguage: replyLanguage ?? language ?? 'auto',
        tamilStyle,
        taskLanguage,
      },
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
  },

  /** Natural neural speech as an MP3 blob (falls back to speechSynthesis client-side). */
  tts: async ({ text, language = 'auto', voice = 'female' }) => {
    let response;
    try {
      response = await fetch(apiUrl('/api/tts'), {
        method: 'POST',
        headers: { ...profileHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, language, voice }),
      });
    } catch {
      throw new ApiError(
        'SILAN backend is not reachable on port 5000 — start it with ./start.sh.',
        0,
        'TTS_UNREACHABLE',
      );
    }
    if (!response.ok) {
      let detail = null;
      try {
        detail = (await response.json())?.error;
      } catch {
        // non-JSON error body
      }
      throw new ApiError(detail ?? `Speech synthesis failed (${response.status})`, response.status, 'TTS_ERROR');
    }
    return response.blob();
  },

  /** Live GitHub issues for the GitHub view / rail (not the sync endpoint). */
  githubIssues: ({ repo, state = 'all' } = {}) => {
    const params = new URLSearchParams({ state });
    if (repo) params.set('repo', repo);
    return request(`/api/integrations/github/issues?${params.toString()}`);
  },
};
