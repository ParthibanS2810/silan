import { useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  Circle,
  ListChecks,
  Pencil,
  Plus,
  RotateCcw,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { Badge, Card, EmptyState, ErrorBanner, SectionHeading, Spinner } from './ui.jsx';
import { api } from '../lib/api.js';
import {
  PRIORITY_RANK,
  formatDue,
  isOverdue,
  minutesLabel,
  priorityMeta,
  statusSummary,
  whatsappUrl,
} from '../lib/ui.js';

const EMPTY_DRAFT = { title: '', priority: 'medium', dueDate: '', estimatedMinutes: 60 };

const STATUS_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'completed', label: 'Done' },
];

const PRIORITY_FILTERS = [
  { value: 'all', label: 'Any priority' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

function TaskForm({ initial, onSubmit, onCancel, busy, submitLabel = 'Add task' }) {
  const [draft, setDraft] = useState(initial ?? EMPTY_DRAFT);

  const update = (field) => (event) => setDraft((current) => ({ ...current, [field]: event.target.value }));

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!draft.title.trim() || busy) return;
        onSubmit(draft);
      }}
      className="space-y-3 rounded-xl border border-line bg-canvas/50 p-3"
    >
      <input
        autoFocus
        value={draft.title}
        onChange={update('title')}
        placeholder="What needs to happen?"
        className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-body placeholder:text-line-strong focus:border-accent/60 focus:outline-none"
      />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-muted">Priority</span>
          <select
            value={draft.priority}
            onChange={update('priority')}
            className="w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-sm text-body focus:border-accent/60 focus:outline-none"
          >
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-muted">Due</span>
          <input
            type="date"
            value={draft.dueDate ?? ''}
            onChange={update('dueDate')}
            className="w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-sm text-body focus:border-accent/60 focus:outline-none"
          />
        </label>

        <label className="col-span-2 block sm:col-span-1">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-muted">Minutes</span>
          <input
            type="number"
            min={5}
            max={480}
            step={5}
            value={draft.estimatedMinutes}
            onChange={update('estimatedMinutes')}
            className="w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-sm text-body focus:border-accent/60 focus:outline-none"
          />
        </label>
      </div>

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="tap rounded-lg border border-line px-3 py-1.5 text-sm text-muted hover:text-body"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy || !draft.title.trim()}
          className="tap inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-soft disabled:opacity-40"
        >
          {busy ? <Spinner className="size-4" /> : <Check className="size-4" aria-hidden="true" />}
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

export default function TaskBoard({ tasks, onChanged }) {
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [creatingBusy, setCreatingBusy] = useState(false);
  const [error, setError] = useState(null);

  const visible = useMemo(() => {
    return tasks
      .filter((task) => statusFilter === 'all' || task.status === statusFilter)
      .filter((task) => priorityFilter === 'all' || task.priority === priorityFilter)
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
        if (a.priority !== b.priority) return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        if (a.due_date !== b.due_date) {
          if (!a.due_date) return 1;
          if (!b.due_date) return -1;
          return a.due_date < b.due_date ? -1 : 1;
        }
        return a.id - b.id;
      });
  }, [tasks, statusFilter, priorityFilter]);

  const run = async (id, action) => {
    setBusyId(id);
    setError(null);
    try {
      await action();
      await onChanged();
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusyId(null);
    }
  };

  const createTask = async (draft) => {
    setCreatingBusy(true);
    setError(null);
    try {
      await api.createTask({
        title: draft.title.trim(),
        priority: draft.priority,
        ...(draft.dueDate ? { dueDate: draft.dueDate } : {}),
        estimatedMinutes: Number(draft.estimatedMinutes) || 60,
      });
      setCreating(false);
      await onChanged();
    } catch (caught) {
      setError(caught.message);
    } finally {
      setCreatingBusy(false);
    }
  };

  const saveEdit = async (id, draft) => {
    setError(null);
    try {
      await api.updateTask(id, {
        title: draft.title.trim(),
        priority: draft.priority,
        dueDate: draft.dueDate || null,
        estimatedMinutes: Number(draft.estimatedMinutes) || 60,
      });
      setEditingId(null);
      await onChanged();
    } catch (caught) {
      setError(caught.message);
    }
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Tasks</h1>
          <p className="mt-1 text-sm text-muted">
            {tasks.filter((task) => task.status === 'pending').length} pending ·{' '}
            {tasks.filter((task) => task.status === 'completed').length} done
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={whatsappUrl(statusSummary(tasks))}
            target="_blank"
            rel="noopener noreferrer"
            className="tap inline-flex items-center gap-1.5 rounded-lg border border-good/40 bg-good/10 px-2.5 py-1.5 text-xs font-medium text-good transition-colors hover:bg-good/20"
          >
            <Share2 className="size-4" aria-hidden="true" />
            WhatsApp
          </a>
          <button
            type="button"
            onClick={() => setCreating((value) => !value)}
            className="tap inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-soft"
          >
            {creating ? <X className="size-4" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
            {creating ? 'Close' : 'New task'}
          </button>
        </div>
      </header>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {creating ? (
        <Card className="p-3">
          <TaskForm
            onSubmit={createTask}
            onCancel={() => setCreating(false)}
            busy={creatingBusy}
            initial={EMPTY_DRAFT}
          />
        </Card>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-line bg-surface p-0.5">
          {STATUS_FILTERS.map((filter) => (
            <button
              key={filter.value}
              type="button"
              onClick={() => setStatusFilter(filter.value)}
              className={`rounded-md px-2.5 py-1 text-xs transition-colors ${
                statusFilter === filter.value
                  ? 'bg-raised text-ink'
                  : 'text-muted hover:text-body'
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>

        <select
          value={priorityFilter}
          onChange={(event) => setPriorityFilter(event.target.value)}
          className="rounded-lg border border-line bg-surface px-2 py-1 text-xs text-body focus:outline-none"
        >
          {PRIORITY_FILTERS.map((filter) => (
            <option key={filter.value} value={filter.value}>
              {filter.label}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2">
        {visible.length === 0 ? (
          <Card className="p-4">
            <EmptyState
              icon={ListChecks}
              title={tasks.length ? 'Nothing matches these filters' : 'No tasks yet'}
              hint={
                tasks.length
                  ? 'Try a different status or priority.'
                  : 'Add one here, or just tell the agent what needs doing.'
              }
            />
          </Card>
        ) : null}

        {visible.map((task) => {
          const meta = priorityMeta(task.priority);
          const overdue = isOverdue(task);
          const due = formatDue(task.due_date);
          const done = task.status === 'completed';
          const busy = busyId === task.id;

          return (
            <Card key={task.id} className={`p-3 ${done ? 'opacity-70' : ''}`}>
              {editingId === task.id ? (
                <TaskForm
                  initial={{
                    title: task.title,
                    priority: task.priority,
                    dueDate: task.due_date ?? '',
                    estimatedMinutes: task.estimated_minutes ?? 60,
                  }}
                  onSubmit={(draft) => saveEdit(task.id, draft)}
                  onCancel={() => setEditingId(null)}
                  busy={busy}
                  submitLabel="Save"
                />
              ) : (
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      run(task.id, () =>
                        done ? api.updateTask(task.id, { status: 'pending' }) : api.completeTask(task.id),
                      )
                    }
                    aria-label={done ? 'Mark as pending' : 'Mark as done'}
                    className={`tap mt-0.5 inline-flex shrink-0 items-center justify-center rounded-full border transition-colors ${
                      done
                        ? 'border-good/50 bg-good/15 text-good'
                        : 'border-line-strong text-line-strong hover:border-good/50 hover:text-good'
                    }`}
                  >
                    {busy ? (
                      <Spinner className="size-3" />
                    ) : done ? (
                      <Check className="size-4" aria-hidden="true" />
                    ) : (
                      <Circle className="size-4" aria-hidden="true" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p
                        className={`text-sm font-medium ${
                          done ? 'text-muted line-through' : 'text-ink'
                        }`}
                      >
                        {task.title}
                      </p>
                      <Badge tone={task.priority === 'high' ? 'bad' : task.priority === 'low' ? 'good' : 'warn'}>
                        {meta.label}
                      </Badge>
                      {task.source === 'github' ? <Badge tone="accent">GitHub</Badge> : null}
                      {overdue ? <Badge tone="bad">Overdue</Badge> : null}
                    </div>

                    {task.description ? (
                      <p className="mt-1 line-clamp-2 text-xs text-muted">{task.description}</p>
                    ) : null}

                    <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-muted">
                      {due ? (
                        <span className={`inline-flex items-center gap-1 ${overdue ? 'text-bad' : ''}`}>
                          <CalendarDays className="size-3" aria-hidden="true" />
                          {due}
                        </span>
                      ) : null}
                      <span className="inline-flex items-center gap-1">
                        <RotateCcw className="size-3" aria-hidden="true" />
                        {minutesLabel(task.estimated_minutes ?? 60)}
                      </span>
                      <span className="tabular-nums text-line-strong">#{task.id}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setEditingId(task.id)}
                      aria-label={`Edit ${task.title}`}
                      className="tap inline-flex items-center justify-center rounded-lg border border-transparent px-2 text-muted hover:border-line hover:text-ink"
                    >
                      <Pencil className="size-4" aria-hidden="true" />
                    </button>
                    {confirmId === task.id ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setConfirmId(null);
                          run(task.id, () => api.deleteTask(task.id));
                        }}
                        className="rounded-lg border border-bad/50 bg-bad/15 px-2 py-1 text-[11px] font-medium text-bad"
                      >
                        Sure?
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmId(task.id);
                          setTimeout(() => setConfirmId((current) => (current === task.id ? null : current)), 4000);
                        }}
                        aria-label={`Delete ${task.title}`}
                        className="tap inline-flex items-center justify-center rounded-lg border border-transparent px-2 text-muted hover:border-line hover:text-bad"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <Card className="p-4">
        <SectionHeading
          title="One-tap share"
          description="Send today's status to WhatsApp without copying anything."
        />
        <a
          href={whatsappUrl(statusSummary(tasks))}
          target="_blank"
          rel="noopener noreferrer"
          className="tap inline-flex items-center gap-2 rounded-lg border border-line bg-raised px-3 py-2 text-sm text-body hover:border-line-strong"
        >
          <Share2 className="size-4 text-good" aria-hidden="true" />
          Share status on WhatsApp
        </a>
      </Card>
    </div>
  );
}
