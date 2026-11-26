// Tiny shared primitives so each view stays readable.
const BADGE_TONES = {
  neutral: 'border-line-strong/60 bg-raised text-muted',
  accent: 'border-accent/40 bg-accent/10 text-accent-soft',
  good: 'border-good/30 bg-good/10 text-good',
  warn: 'border-warn/30 bg-warn/10 text-warn',
  bad: 'border-bad/30 bg-bad/10 text-bad',
};

export function Card({ className = '', children, ...rest }) {
  return (
    <section
      className={`rounded-2xl border border-line bg-surface/90 shadow-[0_1px_0_0_rgba(255,255,255,0.03)_inset] ${className}`}
      {...rest}
    >
      {children}
    </section>
  );
}

export function SectionHeading({ title, description, action }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h2 className="text-base font-semibold text-ink">{title}</h2>
        {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Badge({ tone = 'neutral', className = '', children }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-5 ${BADGE_TONES[tone] ?? BADGE_TONES.neutral} ${className}`}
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
      className={`inline-block animate-spin rounded-full border-2 border-line-strong border-t-accent ${className}`}
    />
  );
}

export function EmptyState({ icon: Icon, title, hint, action }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line px-6 py-10 text-center">
      {Icon ? <Icon className="size-6 text-line-strong" aria-hidden="true" /> : null}
      <p className="text-sm font-medium text-body">{title}</p>
      {hint ? <p className="max-w-sm text-xs text-muted">{hint}</p> : null}
      {action}
    </div>
  );
}

export function ErrorBanner({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-bad/30 bg-bad/10 px-3 py-2 text-sm text-bad"
    >
      <span>{message}</span>
      {onDismiss ? (
        <button type="button" onClick={onDismiss} className="text-xs underline underline-offset-2">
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
  prioritizeTasks: 'accent',
  generateDailyPlan: 'accent',
  getProductivitySummary: 'neutral',
};

export function ToolChip({ name, status = 'success', summary }) {
  const tone = status === 'error' ? 'bad' : (TOOL_TONES[name] ?? 'neutral');
  return (
    <span
      title={summary ?? name}
      className={`inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[11px] leading-4 ${BADGE_TONES[tone]}`}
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
        <span className="block text-sm text-body">{label}</span>
        {hint ? <span className="mt-0.5 block text-xs text-muted">{hint}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${
          checked ? 'border-accent/60 bg-accent' : 'border-line-strong bg-raised'
        }`}
      >
        <span
          className={`absolute top-0.5 size-[18px] rounded-full bg-white transition-transform ${
            checked ? 'translate-x-[1.35rem]' : 'translate-x-[2px]'
          }`}
        />
      </button>
    </label>
  );
}
