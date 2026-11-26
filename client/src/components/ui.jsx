// Shared primitives. Everything glass, no sharp edges.
const BADGE_TONES = {
  neutral: 'border-white/[0.09] bg-white/[0.04] text-muted',
  accent: 'border-accent/30 bg-accent/12 text-accent-soft',
  good: 'border-good/30 bg-good/10 text-good',
  warn: 'border-amber/30 bg-amber/10 text-amber',
  bad: 'border-bad/30 bg-bad/10 text-bad',
  amethyst: 'border-amethyst/30 bg-amethyst/12 text-amethyst-soft',
};

export function Card({ className = '', interactive = false, children, ...rest }) {
  return (
    <section
      className={`glass rounded-3xl ${interactive ? 'glass-hover' : ''} ${className}`}
      {...rest}
    >
      {children}
    </section>
  );
}

export function SectionHeading({ title, description, action }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-3">
      <div>
        <h2 className="text-[14px] font-semibold tracking-tight text-ink">{title}</h2>
        {description ? <p className="mt-1 text-[12px] leading-5 text-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Badge({ tone = 'neutral', className = '', children }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium leading-4 ${BADGE_TONES[tone] ?? BADGE_TONES.neutral} ${className}`}
    >
      {children}
    </span>
  );
}

export function Spinner({ className = 'size-4' }) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={`inline-block animate-spin rounded-full border-2 border-white/15 border-t-accent-soft ${className}`}
    />
  );
}

export function EmptyState({ icon: Icon, title, hint, action }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/[0.08] px-6 py-10 text-center">
      {Icon ? <Icon className="size-5 text-line-strong" aria-hidden="true" /> : null}
      <p className="text-[13px] font-medium text-body">{title}</p>
      {hint ? <p className="max-w-sm text-[11px] leading-5 text-muted">{hint}</p> : null}
      {action}
    </div>
  );
}

export function ErrorBanner({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="mb-3 flex items-start justify-between gap-3 rounded-2xl border border-bad/30 bg-bad/10 px-3 py-2 text-[12px] text-bad"
    >
      <span>{message}</span>
      {onDismiss ? (
        <button type="button" onClick={onDismiss} className="text-[11px] underline underline-offset-2">
          dismiss
        </button>
      ) : null}
    </div>
  );
}

const TOOL_TONES = {
  createTask: 'good',
  completeTask: 'good',
  updateTask: 'accent',
  deleteTask: 'bad',
  getTasks: 'neutral',
  prioritizeTasks: 'amethyst',
  generateDailyPlan: 'amethyst',
  getProductivitySummary: 'neutral',
  checkGitHubIssues: 'amethyst',
};

export function ToolChip({ name, status = 'success', summary }) {
  const tone = status === 'error' ? 'bad' : (TOOL_TONES[name] ?? 'neutral');
  return (
    <span
      title={summary ?? name}
      className={`inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[10px] leading-4 transition-colors duration-300 ${BADGE_TONES[tone]}`}
    >
      <span aria-hidden="true" className={status === 'error' ? 'text-bad' : 'text-good'}>
        {status === 'error' ? '✕' : '✓'}
      </span>
      <span className="truncate">{name}</span>
    </span>
  );
}

export function Toggle({ checked, onChange, label, hint, disabled = false }) {
  return (
    <label className={`flex items-center justify-between gap-4 ${disabled ? 'opacity-50' : ''}`}>
      <span>
        <span className="block text-[13px] text-body">{label}</span>
        {hint ? <span className="mt-0.5 block text-[11px] text-muted">{hint}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-all duration-300 ${
          checked
            ? 'border-accent/50 bg-gradient-to-r from-accent to-amber'
            : 'border-white/[0.1] bg-white/[0.06]'
        }`}
      >
        <span
          className={`size-[18px] rounded-full bg-white shadow transition-transform duration-300 ${
            checked ? 'translate-x-[20px]' : 'translate-x-0'
          }`}
        />
      </button>
    </label>
  );
}
