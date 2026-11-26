import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  Mic,
  MicOff,
  MessagesSquare,
  Send,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Card, EmptyState, ToolChip } from './ui.jsx';
import { mergeText, relativeTime } from '../lib/ui.js';
import { LANGUAGES, TAMIL_STYLES, languageLabel, needsTamilStyle, tamilStyleLabel } from '../lib/languages.js';

const EXAMPLES = [
  'Add a high-priority task to finish the landing page tonight.',
  'Finish project, study 2 hours, 3 PM meeting, submit assignment tomorrow. Plan my day.',
  'What is left for today? Prioritise it.',
];

function ToolList({ toolCalls }) {
  if (!toolCalls?.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {toolCalls.map((call, index) => (
        <ToolChip
          key={`${call.name}-${index}`}
          name={call.name}
          status={call.status}
          summary={JSON.stringify(call.args ?? {})}
        />
      ))}
    </div>
  );
}

export default function AgentChat({
  messages,
  sending,
  onSend,
  voice,
  language = 'auto',
  tamilStyle = 'colloquial',
  onLanguageChange,
  onTamilStyleChange,
}) {
  const [input, setInput] = useState('');
  const feedRef = useRef(null);
  // Whatever was typed before the mic opened is preserved as a prefix.
  const prefixRef = useRef('');

  useEffect(() => {
    const node = feedRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, sending]);

  const submit = () => {
    const text = input.trim();
    // Single-flight: the parent also guards, this keeps the button honest.
    if (!text || sending) return;
    setInput('');
    onSend(text);
  };

  const startMic = () => {
    prefixRef.current = input.trim();
    voice.startListening({
      // Every partial word lands in the textarea immediately — no flicker.
      onTranscriptChange: (live) => setInput(mergeText(prefixRef.current, live)),
      onFinalTranscript: (transcript) => {
        setInput(mergeText(prefixRef.current, transcript));
        prefixRef.current = '';
      },
    });
  };

  return (
    <div className="flex min-h-0 flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Agent</h1>
          <p className="mt-1 text-sm text-muted">
            Every reply is backed by a validated tool call on your own SQLite database.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={language}
            onChange={(event) => onLanguageChange?.(event.target.value)}
            disabled={sending}
            aria-label="Reply language"
            title="Language the agent replies in and writes task titles in"
            className="tap rounded-lg border border-line bg-surface px-2 py-1.5 text-xs text-body focus:border-accent/60 focus:outline-none disabled:opacity-50"
          >
            {LANGUAGES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          {needsTamilStyle(language) ? (
            <select
              value={tamilStyle}
              onChange={(event) => onTamilStyleChange?.(event.target.value)}
              disabled={sending}
              aria-label="Tamil style"
              title="Tamil register used for replies and task titles"
              className="tap rounded-lg border border-line bg-surface px-2 py-1.5 text-xs text-body focus:border-accent/60 focus:outline-none disabled:opacity-50"
            >
              {TAMIL_STYLES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          ) : null}

          {voice.ttsSupported ? (
            <button
              type="button"
              onClick={() => voice.setAutoSpeak(!voice.autoSpeak)}
              className={`tap inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                voice.autoSpeak
                  ? 'border-good/40 bg-good/10 text-good'
                  : 'border-line text-muted hover:text-body'
              }`}
              aria-pressed={voice.autoSpeak}
            >
              {voice.autoSpeak ? (
                <Volume2 className="size-4" aria-hidden="true" />
              ) : (
                <VolumeX className="size-4" aria-hidden="true" />
              )}
              {voice.autoSpeak ? 'Speaking replies' : 'Silent'}
            </button>
          ) : null}

          <button
            type="button"
            onClick={voice.stopSpeaking}
            disabled={!voice.speaking}
            className="tap inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs text-muted transition-colors hover:text-body disabled:opacity-40"
          >
            <Square className="size-3.5" aria-hidden="true" />
            Stop
          </button>
        </div>
      </header>

      <Card className="flex min-h-[24rem] flex-1 flex-col overflow-hidden p-0">
        <div ref={feedRef} className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.length === 0 ? (
            <EmptyState
              icon={MessagesSquare}
              title="Say what needs doing"
              hint="SILAN breaks the sentence into tasks, schedules them, and answers out loud."
              action={
                <div className="mt-2 flex flex-col gap-1.5">
                  {EXAMPLES.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => setInput(example)}
                      className="rounded-lg border border-line bg-raised/50 px-3 py-1.5 text-left text-xs text-muted transition-colors hover:border-line-strong hover:text-body"
                    >
                      {example}
                    </button>
                  ))}
                </div>
              }
            />
          ) : null}

          {messages.map((message) => {
            const isUser = message.role === 'user';
            return (
              <div key={message.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] animate-rise rounded-2xl border px-3 py-2 text-sm ${
                    isUser
                      ? 'border-accent/40 bg-accent/15 text-ink'
                      : message.error
                        ? 'border-bad/30 bg-bad/10 text-bad'
                        : 'border-line bg-raised/70 text-body'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {message.error ? (
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    ) : null}
                    <p className="whitespace-pre-wrap break-words">{message.text}</p>
                  </div>

                  {!isUser ? <ToolList toolCalls={message.toolCalls} /> : null}

                  <div className="mt-1 flex items-center gap-2 text-[10px] text-line-strong">
                    <span>{isUser ? 'You' : (message.model ?? 'SILAN')}</span>
                    {message.at ? <span>· {relativeTime(message.at)}</span> : null}
                    {!isUser && message.toolCalls?.length ? (
                      <span>· {message.toolCalls.length} tool calls</span>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}

          {sending ? (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2 rounded-2xl border border-line bg-raised/50 px-3 py-2 text-xs text-muted">
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                SILAN is working through your tools…
              </div>
            </div>
          ) : null}
        </div>

        <div className="border-t border-line bg-surface p-3">
          <div className="rounded-xl border border-line bg-canvas/60 p-2">
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  submit();
                }
              }}
              rows={2}
              disabled={sending}
              placeholder={sending ? 'Waiting for this turn to finish…' : 'Tell SILAN what to do…'}
              className="w-full resize-none bg-transparent px-2 py-1 text-sm text-body placeholder:text-line-strong focus:outline-none disabled:opacity-60"
            />

            {voice.listening ? (
              <p className="px-2 pb-1 text-xs text-accent-soft">
                Listening… speak freely, the mic closes after 3.5s of silence.
              </p>
            ) : null}
            {voice.sttError ? <p className="px-2 pb-1 text-xs text-warn">{voice.sttError}</p> : null}

            <div className="flex items-center justify-between gap-2 px-1 pt-1">
              <div className="flex items-center gap-2">
                {voice.sttSupported ? (
                  <button
                    type="button"
                    onClick={voice.listening ? voice.stopListening : startMic}
                    disabled={sending}
                    aria-label={voice.listening ? 'Stop listening' : 'Speak your command'}
                    className={`tap inline-flex items-center justify-center rounded-lg border px-2.5 transition-colors disabled:opacity-40 ${
                      voice.listening
                        ? 'border-accent/60 bg-accent/20 text-accent-soft'
                        : 'border-line text-muted hover:text-ink'
                    }`}
                  >
                    <Mic className="size-4" aria-hidden="true" />
                  </button>
                ) : (
                  <span
                    title="Speech recognition is unavailable here (iOS Safari). Typing still works."
                    className="tap inline-flex items-center justify-center rounded-lg border border-line px-2.5 text-line-strong"
                  >
                    <MicOff className="size-4" aria-hidden="true" />
                  </span>
                )}
                <span className="hidden text-[11px] text-line-strong sm:inline">
                  Enter sends · Shift+Enter adds a line
                </span>
              </div>

              <button
                type="button"
                onClick={submit}
                disabled={sending || !input.trim()}
                className="tap inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-40"
              >
                {sending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="size-4" aria-hidden="true" />
                )}
                {sending ? 'Running' : 'Send'}
              </button>
            </div>
          </div>

          <p className="mt-2 px-1 text-[11px] leading-4 text-line-strong">
            {languageLabel(language)}
            {needsTamilStyle(language) ? ` · ${tamilStyleLabel(tamilStyle)}` : ''} · One request at a
            time. SILAN never retries a command automatically — if a turn fails, check the task list
            before sending it again, because tools may already have run.
          </p>
        </div>
      </Card>
    </div>
  );
}
