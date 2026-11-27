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
          className="tap inline-flex items-center gap-1.5 rounded-2xl border border-line bg-active/25 px-3 py-1.5 text-[12px] text-body transition-colors duration-150 hover:border-line-strong hover:bg-active/40 disabled:opacity-40"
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
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-left text-[13px]">
                <thead className="border-b border-line text-[11px] text-muted">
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

          </>
        )}
      </Card>
    </div>
  );
}
