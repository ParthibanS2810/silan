import { useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  CircleDot,
  Download,
  MessageSquare,
  PanelRightClose,
  RefreshCw,
  TriangleAlert,
} from 'lucide-react';
import { Badge, Spinner } from './ui.jsx';
import { relativeTime } from '../lib/ui.js';

const STATES = [
  { value: 'open', label: 'Open' },
  { value: 'closed', label: 'Closed' },
  { value: 'all', label: 'All' },
];

function IssueRow({ issue, imported, importing, onImport, index = 0 }) {
  return (
    <li className="stagger-in relative" style={{ '--i': index }}>
      <a
        href={issue.html_url}
        target="_blank"
        rel="noopener noreferrer"
        className="neu-soft neu-hover group block rounded-2xl border-line px-3 pb-11 pt-3 transition-all duration-300 ease-out hover:border-line-strong hover:bg-active/40"
      >
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-muted">#{issue.number}</span>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${
              issue.state === 'open'
                ? 'border-good/30 bg-good/10 text-good'
                : 'border-line-strong/60 bg-active/40 text-muted'
            }`}
          >
            {issue.state === 'open' ? (
              <CircleDot className="size-2.5" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="size-2.5" aria-hidden="true" />
            )}
            {issue.state}
          </span>
          <ArrowUpRight className="ml-auto size-3.5 text-line-strong opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
        </div>

        <p className="mt-1.5 line-clamp-2 text-[13px] font-medium leading-5 text-ink">{issue.title}</p>

        <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-muted">
          {issue.repository ? (
            <span className="font-mono text-[10px] text-line-strong">{issue.repository}</span>
          ) : null}
          <span className="inline-flex items-center gap-1">
            <MessageSquare className="size-3" aria-hidden="true" />
            <span className="font-mono">{issue.comments ?? 0}</span>
          </span>
          {issue.updated_at ? <span className="font-mono">{relativeTime(issue.updated_at)}</span> : null}
          {imported ? <Badge tone="good">in tasks</Badge> : null}
        </div>
      </a>

      <button
        type="button"
        onClick={() => onImport(issue)}
        disabled={Boolean(importing)}
        title={
          imported
            ? 'Already in your task board'
            : `Import open issues from ${issue.repository ?? 'this repository'}`
        }
        className="absolute bottom-2.5 right-2.5 z-10 inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent/15 px-2 py-1 text-[10px] font-medium text-accent-soft transition-all duration-300 hover:bg-accent/25 disabled:opacity-50"
      >
        {importing ? (
          <Spinner className="size-3 border-accent-soft/40 border-t-accent-soft" />
        ) : (
          <Download className="size-3" aria-hidden="true" />
        )}
        {importing ? 'Importing' : imported ? 'Import again' : 'Import'}
      </button>
    </li>
  );
}

export default function GitHubRail({
  data,
  query,
  loading,
  error,
  importingRepo,
  importedNumbers,
  note,
  onQueryChange,
  onRefresh,
  onImport,
  onClose,
  className = '',
}) {
  const [repoDraft, setRepoDraft] = useState(query?.repo ?? '');
  const totals = data?.totals ?? { open: 0, closed: 0, issues: 0 };

  const applyRepo = (event) => {
    event.preventDefault();
    onQueryChange({ ...query, repo: repoDraft.trim() });
  };

  return (
    <aside className={`neu flex flex-col overflow-hidden rounded-3xl ${className || 'w-[300px] shrink-0'}`}>
      <header className="flex items-start justify-between gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-[13px] font-semibold tracking-tight text-ink">GitHub issues</h2>
          <p className="mt-0.5 truncate font-mono text-[10px] text-muted">
            {data ? `@${data.account ?? 'unknown'} · ${data.scope}` : 'live inspector'}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onRefresh?.(query)}
            disabled={loading}
            aria-label="Refresh GitHub issues"
            className="tap inline-flex items-center justify-center rounded-xl border border-line px-2 text-muted transition-all duration-300 hover:border-line-strong hover:text-ink disabled:opacity-50"
          >
            {loading ? <Spinner className="size-3.5" /> : <RefreshCw className="size-3.5" />}
          </button>
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Collapse GitHub rail"
              className="tap inline-flex items-center justify-center rounded-xl border border-line px-2 text-muted transition-all duration-300 hover:border-line-strong hover:text-ink"
            >
              <PanelRightClose className="size-3.5" />
            </button>
          ) : null}
        </div>
      </header>

      <div className="space-y-2 border-b border-line px-3 py-2.5">
        <div className="flex items-center gap-1 rounded-xl bg-active/25 p-0.5">
          {STATES.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => onQueryChange({ ...query, state: option.value })}
              className={`flex-1 rounded-lg px-2 py-1 text-[11px] transition-all duration-300 ${
                query?.state === option.value
                  ? 'bg-active/40 text-ink shadow-sm'
                  : 'text-muted hover:text-body'
              }`}
            >
              {option.label}
              <span className="ml-1 font-mono text-[10px] text-line-strong">
                {totals[option.value] ?? 0}
              </span>
            </button>
          ))}
        </div>

        <form onSubmit={applyRepo} className="flex items-center gap-1.5">
          <input
            value={repoDraft}
            onChange={(event) => setRepoDraft(event.target.value)}
            placeholder="owner/repo (optional)"
            aria-label="Filter GitHub issues by repository"
            className="min-w-0 flex-1 rounded-xl border border-line bg-active/25 px-2.5 py-1.5 font-mono text-[11px] text-body placeholder:text-line-strong transition-colors duration-300 focus:border-amethyst/50 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-xl border border-line px-2 py-1.5 text-[11px] text-muted transition-all duration-300 hover:border-line-strong hover:text-ink"
          >
            Load
          </button>
        </form>

        {note ? <p className="text-[10px] leading-4 text-amber">{note}</p> : null}
      </div>

      <div className="rubber-band min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {error ? (
          <div className="rounded-2xl border border-bad/30 bg-bad/10 p-3 text-[11px] leading-5 text-bad">
            <TriangleAlert className="mb-1 size-3.5" aria-hidden="true" />
            {error}
          </div>
        ) : null}

        {!error && loading && !data ? (
          <div className="flex items-center gap-2 px-1 py-6 text-[11px] text-muted">
            <Spinner className="size-3.5" /> Reading GitHub…
          </div>
        ) : null}

        {!error && data && data.issues.length === 0 ? (
          <p className="px-1 py-6 text-center text-[11px] text-muted">
            No {query?.state ?? 'open'} issues{data.repo ? ` in ${data.repo}` : ' assigned to you'}.
          </p>
        ) : null}

        <ul className="space-y-2">
          {(data?.issues ?? []).map((issue, index) => (
            <IssueRow
              key={`${issue.repository ?? 'repo'}-${issue.number}`}
              index={Math.min(index, 12)}
              issue={issue}
              imported={importedNumbers?.has(issue.number)}
              importing={importingRepo === issue.repository}
              onImport={onImport}
            />
          ))}
        </ul>

        {data?.truncated ? (
          <p className="px-1 pt-2 text-[10px] text-amber">
            Showing the first pages only — narrow the filter to see more.
          </p>
        ) : null}
      </div>
    </aside>
  );
}
