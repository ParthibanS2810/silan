// Shared GitHub REST access. One place that knows about tokens, pagination and
// response shapes, so the agent tool and the HTTP routes cannot drift apart.
const GITHUB_API = 'https://api.github.com';
export const GITHUB_PAGE_SIZE = 100;
/** Hard cap on pagination so one tool call cannot walk a huge issue tracker. */
const MAX_PAGES = 5;

export class GitHubApiError extends Error {
  constructor(message, { status = 502, code = 'GITHUB_ERROR', detail } = {}) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

export function githubHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'silan-agent',
  };
}

/** Parses the RFC 5988 `Link` header and returns the rel="next" URL, if any. */
function nextPageUrl(linkHeader) {
  if (!linkHeader) return null;
  for (const part of linkHeader.split(',')) {
    const match = /<([^>]+)>;\s*rel="next"/.exec(part);
    if (match) return match[1];
  }
  return null;
}

async function githubGetPage(token, pathOrUrl, { timeout = 12_000 } = {}) {
  const url = /^https?:\/\//.test(pathOrUrl) ? pathOrUrl : `${GITHUB_API}${pathOrUrl}`;
  let response;
  try {
    response = await fetch(url, {
      headers: githubHeaders(token),
      signal: AbortSignal.timeout(timeout),
    });
  } catch (error) {
    const timedOut = /timeout|timed out|abort/i.test(error?.message ?? '');
    throw new GitHubApiError(
      timedOut ? 'GitHub request timed out' : `GitHub request failed: ${error?.message ?? 'network error'}`,
      { code: timedOut ? 'GITHUB_TIMEOUT' : 'GITHUB_ERROR' },
    );
  }

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new GitHubApiError(`GitHub returned ${response.status}`, {
      status: response.status === 401 ? 401 : 502,
      code: response.status === 401 ? 'GITHUB_AUTH' : 'GITHUB_ERROR',
      detail,
    });
  }

  const data = await response.json();
  const next = nextPageUrl(response.headers.get('link'));
  return { data, next };
}

async function githubGet(token, path, options) {
  const { data } = await githubGetPage(token, path, options);
  return data;
}

/** Login of the account the PAT belongs to; also validates the token. */
export async function getAccount(token) {
  const account = await githubGet(token, '/user');
  return account?.login ?? null;
}

/**
 * Open/closed/all issues for one repo, or everywhere the token's user is
 * assigned. Pull requests are dropped — they are not issues to work on.
 */
export async function listIssues({ token, repo = null, state = 'open' }) {
  // GitHub paginates PRs and issues together, so a single page under-counts
  // badly on busy repos. Follow rel="next" up to MAX_PAGES.
  let path = repo
    ? `/repos/${repo}/issues?state=${state}&per_page=${GITHUB_PAGE_SIZE}`
    : `/issues?state=${state}&filter=assigned&per_page=${GITHUB_PAGE_SIZE}`;

  const collected = [];
  let pages = 0;

  while (path && pages < MAX_PAGES) {
    const { data, next } = await githubGetPage(token, path);
    collected.push(...(Array.isArray(data) ? data : []));
    pages += 1;
    path = next;
  }

  return {
    issues: collected.filter((issue) => !issue.pull_request),
    pages,
    // Non-null path means GitHub had another page we did not read.
    truncated: Boolean(path),
  };
}

/** API issue URL -> browser URL, so comment snippets can be matched to html_url. */
function apiUrlToHtmlUrl(issueUrl) {
  return String(issueUrl ?? '').replace('https://api.github.com/repos/', 'https://github.com/');
}

/** Normalised, UI/LLM-safe view of a GitHub issue. */
export function normalizeIssue(issue, fallbackRepo = null) {
  const url = issue.html_url ?? null;
  return {
    number: issue.number ?? null,
    title: String(issue.title ?? 'Untitled issue'),
    state: issue.state ?? 'open',
    html_url: url,
    url,
    comments: Number.isFinite(issue.comments) ? issue.comments : 0,
    updated_at: issue.updated_at ?? null,
    created_at: issue.created_at ?? null,
    repository:
      fallbackRepo ??
      (url ? url.split('/').slice(3, 5).join('/') : (issue.repository_url?.split('/').slice(-2).join('/') ?? null)),
    labels: (issue.labels ?? []).map((label) => String(label.name ?? label)),
    // Filled in later when comments are requested.
    latestComment: null,
  };
}

const snippet = (body, limit = 140) => {
  const text = String(body ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
};

function commentShape(comment) {
  return {
    author: comment?.user?.login ?? 'unknown',
    snippet: snippet(comment?.body),
    created_at: comment?.created_at ?? null,
  };
}

/**
 * Newest comments across a repo in a single request, keyed by issue URL.
 * Far cheaper than one request per issue.
 */
export async function latestCommentsForRepo({ token, repo, limit = 30 }) {
  const comments = await githubGet(
    token,
    `/repos/${repo}/issues/comments?per_page=${limit}&sort=created&direction=desc`,
  );

  const latest = new Map();
  for (const comment of Array.isArray(comments) ? comments : []) {
    if (!comment.issue_url) continue;
    // Key by the browser URL that normalizeIssue() exposes.
    const key = apiUrlToHtmlUrl(comment.issue_url);
    if (latest.has(key)) continue;
    latest.set(key, commentShape(comment));
  }
  return latest;
}

/** Newest comment for one issue (used when syncing several repos at once). */
export async function latestCommentForIssue({ token, repository, number }) {
  if (!repository || !number) return null;
  try {
    const comments = await githubGet(
      token,
      `/repos/${repository}/issues/${number}/comments?per_page=100`,
    );
    const list = Array.isArray(comments) ? comments : [];
    return list.length ? commentShape(list[list.length - 1]) : null;
  } catch (error) {
    if (error instanceof GitHubApiError) return null;
    throw error;
  }
}

/**
 * Attach latest-comment snippets, bounded so a single tool call cannot fan out
 * into dozens of requests.
 */
export async function attachComments({ token, issues, repo, includeComments, limit = 12 }) {
  if (!includeComments || !issues.length) return { withComments: 0, note: null };

  if (repo) {
    const map = await latestCommentsForRepo({ token, repo });
    let withComments = 0;
    for (const issue of issues) {
      const comment = issue.html_url ? map.get(issue.html_url) : null;
      if (comment) {
        issue.latestComment = comment;
        withComments += 1;
      }
    }
    return { withComments, note: null };
  }

  const targets = issues.filter((issue) => issue.comments > 0).slice(0, limit);
  await Promise.all(
    targets.map(async (issue) => {
      issue.latestComment = await latestCommentForIssue({
        token,
        repository: issue.repository,
        number: issue.number,
      });
    }),
  );

  return {
    withComments: targets.filter((issue) => issue.latestComment).length,
    note:
      issues.filter((issue) => issue.comments > 0).length > targets.length
        ? `Latest comments fetched for the ${targets.length} most recently active issues; comment counts are exact for all.`
        : null,
  };
}
