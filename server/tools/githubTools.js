// `checkGitHubIssues` — the agent's live view of GitHub, so questions like
// "how many issues are still pending?", "did I miss any closed ones?" or "any
// new comments?" are answered from the API instead of from memory.
import { Type } from '@google/genai';
import { ToolValidationError } from './toolErrors.js';
import { attachComments, getAccount, listIssues, normalizeIssue } from '../services/githubApi.js';

const STATES = ['open', 'closed', 'all'];
const REPO_PATTERN = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;
const MAX_RETURNED = 40;

function normalizeState(value) {
  if (value === undefined || value === null || value === '') return 'all';
  const state = String(value).trim().toLowerCase();
  if (!STATES.includes(state)) {
    throw new ToolValidationError(`state must be one of: ${STATES.join(', ')} (got "${value}")`);
  }
  return state;
}

function normalizeRepo(value) {
  if (value === undefined || value === null || value === '') return null;
  const repo = String(value).trim();
  if (!REPO_PATTERN.test(repo)) {
    throw new ToolValidationError('repo must look like "owner/name" — omit it to check every repository');
  }
  return repo;
}

function normalizeIncludeComments(value) {
  if (value === undefined || value === null || value === '') return true;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const lowered = value.trim().toLowerCase();
    if (lowered === 'true') return true;
    if (lowered === 'false') return false;
  }
  throw new ToolValidationError('includeComments must be a boolean');
}

/**
 * Fetch live GitHub issues with exact counts per state plus latest comments.
 * Works for a single repo or for everything assigned to the PAT's account.
 */
export async function checkGitHubIssues(args = {}, context = {}) {
  const repo = normalizeRepo(args.repo);
  const state = normalizeState(args.state);
  const includeComments = normalizeIncludeComments(args.includeComments);
  const token = context.githubPat || process.env.GITHUB_PAT;

  if (!token) {
    throw new ToolValidationError(
      'GITHUB_PAT is not configured on the server, so GitHub cannot be checked. Ask the user to add it to server/.env.',
    );
  }

  const [account, listing] = await Promise.all([
    getAccount(token),
    listIssues({ token, repo, state }),
  ]);

  const normalized = listing.issues
    .map((issue) => normalizeIssue(issue, repo))
    .sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')));

  const totals = {
    issues: normalized.length,
    open: normalized.filter((issue) => issue.state === 'open').length,
    closed: normalized.filter((issue) => issue.state === 'closed').length,
    withComments: normalized.filter((issue) => issue.comments > 0).length,
  };

  const comments = await attachComments({
    token,
    issues: normalized,
    repo,
    includeComments,
  });

  const returned = normalized.slice(0, MAX_RETURNED);
  const notes = [];
  if (comments.note) notes.push(comments.note);
  if (normalized.length > returned.length) {
    notes.push(`Showing the ${returned.length} most recently updated of ${normalized.length} issues.`);
  }
  if (listing.truncated) notes.push('Only the first 100 matching issues were read from GitHub.');

  return {
    scope: repo ? 'repo' : 'assigned',
    repo,
    account,
    state,
    totals,
    issues: returned,
    latestCommentsFound: comments.withComments,
    truncated: listing.truncated,
    note: notes.length ? notes.join(' ') : null,
  };
}

export const checkGitHubIssuesDeclaration = {
  name: 'checkGitHubIssues',
  description:
    'Read live GitHub issues (open, closed or all) with exact counts, comment counts and latest comment snippets. Use for "how many issues are pending?", "did I miss any?", "are there new comments?", or to list issues before importing them. Requires GITHUB_PAT on the server.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      repo: {
        type: Type.STRING,
        description: 'Repository as "owner/name". Omit to check every issue assigned to the authenticated GitHub account.',
      },
      state: {
        type: Type.STRING,
        enum: STATES,
        description: 'Which issues to include. Defaults to all.',
      },
      includeComments: {
        type: Type.BOOLEAN,
        description: 'Include the latest comment snippet per issue. Defaults to true.',
      },
    },
  },
};

export default { checkGitHubIssues, checkGitHubIssuesDeclaration };
