# B1 — DESIGN DOC: SILAN

## 1. Title, Author, Reviewers, Status, Date
- **Title:** SILAN — Autonomous Cross-Platform Personal Task & Daily Execution Agent (Web + Mobile PWA)
- **Author:** S. Parthiban
- **Reviewers:** AI Engineering Partner & Pi Coding Agent (DeepSeek)
- **Status:** Approved for 2-Hour Rapid Build
- **Date:** November 26, 2026

## 2. Context
Traditional to-do apps and standard LLM chat interfaces act as passive storage or text generators—forcing users to manually break down goals, assign priorities, block calendar hours, and copy-paste plans across devices. SILAN solves this friction as an autonomous, voice-enabled web application and installable Progressive Web App (PWA) accessible across desktop, Android, and iOS. It parses messy natural-language requests, executes validated tool calls against a local SQLite database, schedules conflict-free daily timelines, and speaks concise briefings aloud with zero paid dependencies.

## 3. Goals and Non-Goals
### Goals (What SILAN Will Do)
- Execute multi-step backend tool calls (`createTask`, `getTasks`, `updateTask`, `deleteTask`, `completeTask`, `prioritizeTasks`, `generateDailyPlan`, `getProductivitySummary`) via strict JSON schemas.
- Deliver a responsive, mobile-first web interface and installable PWA (`manifest.webmanifest` + mobile bottom navigation + desktop sidebar) usable on Android and iOS browsers.
- Provide a zero-cost hands-free voice loop using browser-native Web Speech API (`SpeechRecognition`) and `SpeechSynthesis`, with graceful text-input fallback on iOS Safari where speech recognition is restricted.
- Route LLM requests on the backend using Google Gemini (`gemini-2.5-flash`) via `@google/genai` as primary, with OpenRouter (`https://openrouter.ai/api/v1`) as an instant fallback toggle.
- Include `.ics` calendar export (compatible with Google Calendar, Apple Calendar, and Android Calendar) and optional GitHub PAT issue import.

### Non-Goals (What SILAN Deliberately Will Not Do)
- Never allow the LLM to execute raw SQL queries or arbitrary shell/JavaScript code.
- Do not use paid speech-to-text/text-to-speech APIs (e.g., ElevenLabs, Whisper API) or native iOS/Android App Store wrappers (React Native/Flutter).
- Do not expose `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, or `GITHUB_PAT` in frontend code.
- Skip full Google OAuth 2.0 consent flows during the 2-hour sprint.

## 4. Design (Interfaces Before Internals)

### Directory Structure (`/home/spidy/Projects/silan`)
```text
silan/
├── PRD.md
├── .gitignore
├── server/
│   ├── .env
│   ├── .env.example
│   ├── package.json
│   ├── index.js                 # Listens on 0.0.0.0:5000 for LAN/mobile access
│   ├── db/
│   │   └── database.js          # SQLite connection & schema init
│   ├── tools/
│   │   └── taskTools.js         # 8 validated tool functions & JSON schemas
│   ├── services/
│   │   └── llmAgent.js          # Multi-turn Gemini + OpenRouter tool-calling loop
│   └── routes/
│       ├── agentRoutes.js       # POST /api/agent/chat, GET /api/logs
│       ├── taskRoutes.js        # CRUD /api/tasks
│       └── scheduleRoutes.js    # GET /api/schedule, /export.ics, /github-import
└── client/
    ├── package.json
    ├── vite.config.js           # @tailwindcss/vite + host: true + /api proxy to :5000
    ├── index.html               # Mobile viewport meta tags + Apple PWA meta tags
    ├── public/
    │   └── manifest.webmanifest # Installable PWA manifest for Android & iOS
    └── src/
        ├── index.css            # @import "tailwindcss"; + obsidian dark theme
        ├── App.jsx              # Responsive desktop sidebar + mobile bottom tab bar
        ├── hooks/
        │   └── useVoice.js      # Web Speech API (STT) + SpeechSynthesis (TTS) + capability check
        └── components/
            ├── Overview.jsx     # Greeting, metrics, AI arena + live schedule split view
            ├── AgentChat.jsx    # Chat feed, live tool-execution chips, mic & TTS controls
            ├── TaskBoard.jsx    # Full CRUD task list, filters, priority badges
            ├── DailyPlanner.jsx # Hourly visual schedule + .ics export button
            ├── ActivityLog.jsx  # Audit history of AI tool calls
            └── Settings.jsx     # Provider toggle (Gemini/OpenRouter), Voice selector, GitHub PAT sync
```

### Cross-Device Web & Mobile PWA Requirements
- **Network Binding:** Vite dev server configured with `server: { host: true, proxy: { '/api': 'http://localhost:5000' } }` and Express bound to `0.0.0.0:5000` so Android/iOS devices on the same Wi-Fi (or via Cloudflare/Tailscale tunnel) connect seamlessly using relative `/api/...` paths.
- **Responsive Layout:** Desktop (`>= 768px`) renders a fixed left sidebar (`240px`); Mobile (`< 768px`, Android & iOS) collapses the sidebar into a sticky bottom navigation bar with safe-area padding (`pb-safe`) and `44px` minimum touch targets.
- **PWA Support:** `client/public/manifest.webmanifest` and `apple-mobile-web-app-capable` meta tags allow "Add to Home Screen" on both Android Chrome and iOS Safari.
- **Voice Graceful Degradation:** `useVoice.js` detects `window.SpeechRecognition || window.webkitSpeechRecognition`. If unsupported on a mobile browser, hide or disable the mic button with a tooltip while keeping text input and `SpeechSynthesis` active.

### Tech Stack & Packages
- **Backend (`server/`):** Node.js (ESM `"type": "module"`), `express`, `cors`, `dotenv`, `better-sqlite3`, `@google/genai`, `openai`.
- **Frontend (`client/`):** React + Vite, `tailwindcss` + `@tailwindcss/vite` (Tailwind v4), `lucide-react`.

### Backend REST API Contracts
- `POST /api/agent/chat`
  - **Request:** `{ "message": string, "provider": "gemini" | "openrouter" }`
  - **Response:** `{ "reply": string, "toolCalls": Array<{ name, args, result, status }>, "tasks": Task[], "schedule": ScheduleBlock[] }`
- `GET /api/tasks` | `POST /api/tasks` | `PATCH /api/tasks/:id` | `DELETE /api/tasks/:id`
- `GET /api/schedule` & `GET /api/schedule/export.ics` (RFC 5545 `.ics` download for Google/Apple Calendar)
- `GET /api/logs` (Returns historical agent tool executions)
- `POST /api/integrations/github` (Fetches open issues via `GITHUB_PAT` and inserts them as tasks)

### Agent Tool Schemas (Strict Backend Validation)
1. `createTask({ title: string, description?: string, priority: "high"|"medium"|"low", dueDate?: string, estimatedMinutes?: number })`
2. `getTasks({ status?: "pending"|"completed"|"all", priority?: "high"|"medium"|"low" })`
3. `updateTask({ id: number, title?: string, priority?: "high"|"medium"|"low", dueDate?: string, status?: "pending"|"completed" })`
4. `deleteTask({ id: number })`
5. `completeTask({ id: number })`
6. `prioritizeTasks({})` — Re-ranks all pending tasks by urgency and deadline proximity.
7. `generateDailyPlan({ startHour?: string, focusMode?: "deep-work"|"balanced" })` — Slots pending tasks into conflict-free hourly blocks in `daily_schedule`.
8. `getProductivitySummary({})` — Aggregates completion rate, overdue items, and high-priority load.

### SQLite Schema (`server/db/silan.db`)
```sql
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  priority TEXT CHECK(priority IN ('high', 'medium', 'low')) DEFAULT 'medium',
  status TEXT CHECK(status IN ('pending', 'completed')) DEFAULT 'pending',
  due_date TEXT,
  estimated_minutes INTEGER DEFAULT 60,
  source TEXT DEFAULT 'manual',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS daily_schedule (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER,
  time_slot TEXT NOT NULL,
  title TEXT NOT NULL,
  block_type TEXT DEFAULT 'task',
  plan_date TEXT NOT NULL,
  FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS agent_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_prompt TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  tool_args TEXT NOT NULL,
  tool_result TEXT NOT NULL,
  provider TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

## 5. Alternatives Considered
1. **Native Mobile Apps (React Native / Flutter):** Rejected because building separate mobile targets plus native builds exceeds the 2-hour sprint window.
2. **Prompt-Only Chatbot + LocalStorage:** Rejected because data would not sync between your laptop and phone, and tool execution would be simulated.
3. **Responsive Web App + PWA + Centralized Local SQLite Backend:** Chosen so your laptop hosts the single SQLite source of truth while desktop, Android, and iOS browsers share live state via `/api` proxy.

## 6. Sovereignty and Privacy
- All tasks, schedules, and execution logs remain stored locally in `/home/spidy/Projects/silan/server/db/silan.db`.
- LLM provider routing is isolated in `server/services/llmAgent.js`.

## 7. Language & Environment
- JavaScript (ES Modules) across `client/` and `server/`.
- Tested on Omarchy Linux (Chromium/Brave) and mobile browsers (Android Chrome / iOS Safari).

## 8. Evaluation and Rollout
- **Eval Gate:**
  1. Single-intent command (`"Add high-priority task to finish landing page tonight"`) -> verifies SQLite insert.
  2. Multi-intent command (`"Finish project, study 2 hours, 3 PM meeting, submit assignment tomorrow. Plan my day."`) -> verifies chained `createTask` + `prioritizeTasks` + `generateDailyPlan` calls and timeline rendering.
  3. Mobile viewport & LAN check -> verifies responsive bottom navigation and live task sync when opened from phone browser.

## 9. Cost Estimate
- **$0.00** (Local SQLite, browser Web Speech APIs, existing Gemini & OpenRouter keys).

# B2 — DECISION RECORD: SILAN
- **Context:** Hard 2-hour build window on Omarchy OS requiring usability across desktop, Android, and iOS with zero paid dependencies.
- **Decision:** Build SILAN as a mobile-first responsive web app and installable PWA backed by Express + SQLite bound to `0.0.0.0` with Vite `/api` proxying, dual Gemini/OpenRouter tool calling, `.ics` calendar export, and optional GitHub PAT import.
- **Owner & Date:** S. Parthiban — November 26, 2026