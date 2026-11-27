import { History, RefreshCw } from 'lucide-react';
import { Badge, Card, EmptyState, Spinner, ToolChip } from './ui.jsx';
import { relativeTime, summarizeToolResult } from '../lib/ui.js';

function statusOf(row) {
  return row.toolResult?.status === 'error' ? 'error' : 'success';
}

export default function ActivityLog({ logs, loading, onRefresh }) {
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">Activity</h1>
          <p className="mt-1 text-[12px] text-muted">
            Every tool the agent executed, straight from the agent_logs table.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="tap inline-flex items-center gap-1.5 rounded-2xl border border-line bg-active/25 px-3 py-1.5 text-[12px] text-body transition-all duration-300 hover:border-line-strong hover:bg-active/40 disabled:opacity-40"
        >
          {loading ? (
            <Spinner className="size-4" />
          ) : (
            <RefreshCw className="size-4" aria-hidden="true" />
          )}
          Refresh
        </button>
      </header>

      <Card className="overflow-hidden p-0">
        {logs.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={History}
              title={loading ? 'Loading history…' : 'No tool calls yet'}
              hint="Send the agent a command and each validated tool run will be logged here."
            />
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line text-[10px] uppercase tracking-[0.14em] text-muted">
                  <tr>
                    <th className="px-4 py-2 font-medium">When</th>
                    <th className="px-4 py-2 font-medium">Tool</th>
                    <th className="px-4 py-2 font-medium">Prompt</th>
                    <th className="px-4 py-2 font-medium">Result</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {logs.map((row) => (
                    <tr key={row.id} className="align-top">
                      <td className="whitespace-nowrap px-4 py-2 font-mono text-[11px] text-muted">
                        {relativeTime(row.created_at)}
                      </td>
                      <td className="px-4 py-2">
                        <ToolChip name={row.tool_name} status={statusOf(row)} />
                      </td>
                      <td className="max-w-[18rem] px-4 py-2 text-xs text-body">
                        <span className="line-clamp-2">{row.user_prompt}</span>
                      </td>
                      <td className="max-w-[16rem] px-4 py-2 font-mono text-[11px] text-muted">
                        <span className="line-clamp-2">{summarizeToolResult(row.toolResult?.data ?? row.toolResult)}</span>
                      </td>
                      <td className="px-4 py-2">
                        <Badge tone={statusOf(row) === 'error' ? 'bad' : 'good'}>
                          {statusOf(row) === 'error' ? 'failed' : 'ok'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="divide-y divide-line md:hidden">
              {logs.map((row, index) => (
                <li
                  key={row.id}
                  className="stagger-in space-y-2 px-3 py-3"
                  style={{ '--i': Math.min(index, 10) }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <ToolChip name={row.tool_name} status={statusOf(row)} />
                    <span className="font-mono text-[10px] text-line-strong">{relativeTime(row.created_at)}</span>
                  </div>
                  <p className="line-clamp-2 text-xs text-body">{row.user_prompt}</p>
                  <p className="line-clamp-2 font-mono text-[11px] text-muted">
                    {summarizeToolResult(row.toolResult?.data ?? row.toolResult)}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}
