// Per-profile quota for requests that spend the OWNER's shared fallback keys.
const WINDOW_MS = 60 * 60 * 1000;
export const SHARED_KEY_LIMIT = 20;

const buckets = new Map();

export function checkSharedKeyLimit(profileId, scope = 'gemini') {
  const key = `${scope}:${profileId}`;
  const now = Date.now();
  const stamps = (buckets.get(key) ?? []).filter((ts) => now - ts < WINDOW_MS);
  if (stamps.length >= SHARED_KEY_LIMIT) {
    buckets.set(key, stamps);
    const retryAfter = Math.ceil((WINDOW_MS - (now - stamps[0])) / 1000);
    const error = new Error(
      `Shared ${scope} key limit reached (${SHARED_KEY_LIMIT}/hour). Add your own key in Settings.`,
    );
    error.status = 429;
    error.code = 'RATE_LIMITED';
    error.retryAfter = retryAfter;
    throw error;
  }
  stamps.push(now);
  buckets.set(key, stamps);
  return { remaining: SHARED_KEY_LIMIT - stamps.length };
}
