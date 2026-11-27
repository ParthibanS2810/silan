// Gemini tool-calling loop for SILAN.
//
// Gemini never touches SQL or the filesystem. It can only emit function calls
// against the 8 declarations in tools/taskTools.js; every call is validated by
// that module before it runs, and every execution is written to agent_logs.
import { FunctionCallingConfigMode, GoogleGenAI } from '@google/genai';
import db from '../db/database.js';
import { executeTool, silanTools } from '../tools/taskTools.js';

const PROVIDER = 'gemini';
const MAX_ITERATIONS = 6;

// Primary model first (PRD choice). The API retires models without warning and
// returns 404 for keys created after retirement, so walk this chain when a model
// is unavailable or overloaded. Override the head of the chain with GEMINI_MODEL.
const MODEL_CHAIN = [...new Set([
  process.env.GEMINI_MODEL,
  'gemini-2.5-flash', // PRD primary; 404s on keys created after its retirement
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
].filter(Boolean))];

const RETRYABLE_MODEL_PATTERN = /(404|429|503|NOT_FOUND|UNAVAILABLE|RESOURCE_EXHAUSTED|no longer available|high demand|overloaded)/i;
const TRANSIENT_PATTERN = /(429|503|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|try again later)/i;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const LANGUAGES = ['auto', 'en', 'ta', 'hi', 'ml', 'te'];
export const TAMIL_STYLES = ['colloquial', 'madurai', 'tanglish', 'formal', 'classical'];
// Limited on purpose: these are the languages task data may be stored in.
export const TASK_LANGUAGES = ['en', 'ta', 'te'];

const TASK_LANGUAGE_LABELS = {
  en: 'English',
  ta: 'Tamil (தமிழ்)',
  te: 'Telugu (తెలుగు)',
};

const LANGUAGE_LABELS = {
  auto: 'Auto — reply in the language the user writes in',
  en: 'English',
  ta: 'Tamil (தமிழ்)',
  hi: 'Hindi (हिन्दी)',
  ml: 'Malayalam (മലയാളം)',
  te: 'Telugu (తెలుగు)',
};

// Each entry is a precise register instruction, not a vague "be casual" hint.
const TAMIL_REGISTERS = {
  colloquial: {
    label: 'Colloquial / everyday Chennai spoken Tamil (பேச்சுத் தமிழ்)',
    rule: `Use the Tamil people actually speak in Chennai:
- Spoken verb endings: பண்ணு, பண்ணிட்டேன், போயிட்டு வரேன், ஆச்சு, இருக்கு, முடியல, சொல்லு, பாரு, வா, போ.
- Spoken contractions and fillers where natural: இருக்கா, என்னாச்சு, சரி, ஓகே, கொஞ்சம், ரொம்ப.
- English loanwords only where a city speaker really uses them (மீட்டிங், டாஸ்க், பிளான், கால்); never whole English sentences.
- No literary or textbook forms (avoid ~அது, ~உள்ளது, ~தான் in formal written style).`,
  },
  madurai: {
    label: 'Warm Southern / Madurai spoken dialect (மதுரை வட்டார வழக்கு)',
    rule: `Use the Madurai region's spoken Tamil:
- Madurai verb and pronoun flavour: வாங்க, போங்க, சொல்லுங்க, பண்ணிடலாம், இருக்குது, வந்துடுச்சு, எப்படி இருக்கீங்க, நல்லா இருக்கேன், ஓம்மா / ஓஹோ as soft agreement.
- Warm, familiar, slightly slangy tone (ண்ணே / தம்பி style address is acceptable when the user uses it).
- Keep Tamil as the frame; English only for real technical nouns, never for whole clauses.`,
  },
  tanglish: {
    label: 'Tanglish — Tamil + English tech-colloquial mix',
    rule: `Mix Tamil grammar with English technical vocabulary the way urban Tamil speakers type:
- Tamil sentence frame, English nouns/verbs where natural: "Task add பண்ணிட்டேன்", "Meeting 3 PM fix ஆச்சு", "Plan ready, check பண்ணுங்க".
- Romanised Tamil (Tanglish) is allowed inline when it reads more naturally than Tamil script, but keep one consistent style within a reply.
- Do not translate tool names or status words; do not drift into full English sentences.`,
  },
  formal: {
    label: 'Clean broadcast / professional Tamil (செந்தமிழ்)',
    rule: `Write clean, professional written Tamil suitable for a news broadcast or an office email:
- Full grammatical sentences with standard verb endings (~உள்ளது, ~செய்துள்ளேன், ~முடிந்தது, ~திட்டமிடப்பட்டுள்ளது).
- Sanskrit-derived words are acceptable if they are standard in modern formal Tamil (திட்டம், தகவல், முக்கியம்).
- Avoid slang, avoid contractions, avoid Romanised Tamil; at most one unavoidable technical loanword per sentence.`,
  },
  classical: {
    label: 'Pure, dignified literary Tamil (தூய தமிழ் / சங்கத் தமிழ் நடை)',
    rule: `Write pure, dignified literary Tamil with the cadence of Sangam-era prose:
- Prefer native Tamil roots and coinages; avoid English loanwords entirely, and avoid Grantha letters (drop ஜ ஷ ஸ ஹ க்ஷ ஸ்ரீ).
- Replace technical loanwords with pure Tamil where the meaning survives: கணினி (computer), தொலைபேசி (phone), கூடல் / கலந்துரையாடல் (meeting), பட்டியல் (list), திட்டம் (plan), நேரம் (time).
- Elevated but still clear: no modern slang, no Romanised Tamil, no code-switching. If a concept truly has no Tamil word, describe it in Tamil instead of borrowing.`,
  },
};

const SCRIPT_PATTERNS = [
  { language: 'ta', re: /[\u0B80-\u0BFF]/ },
  { language: 'hi', re: /[\u0900-\u097F]/ },
  { language: 'ml', re: /[\u0D00-\u0D7F]/ },
  { language: 'te', re: /[\u0C00-\u0C7F]/ },
];

/**
 * Which language the user actually wrote in — decided by script, not by guesswork.
 * Latin script (including romanised "Tanglish") counts as English so an English
 * prompt never draws a Tamil reply.
 */
export function detectMessageLanguage(message) {
  const text = String(message ?? '');
  for (const { language, re } of SCRIPT_PATTERNS) {
    if (re.test(text)) return language;
  }
  return 'en';
}

function normalizeAgentOptions({ language, replyLanguage, tamilStyle, taskLanguage } = {}) {
  const requestedReply = replyLanguage === undefined || replyLanguage === null || replyLanguage === '' ? language : replyLanguage;
  const reply =
    requestedReply === undefined || requestedReply === null || requestedReply === ''
      ? 'auto'
      : String(requestedReply).trim().toLowerCase();
  if (!LANGUAGES.includes(reply)) {
    throw new AgentError(`replyLanguage must be one of: ${LANGUAGES.join(', ')}`, 400, 'VALIDATION_ERROR');
  }

  const style =
    tamilStyle === undefined || tamilStyle === null || tamilStyle === ''
      ? 'colloquial'
      : String(tamilStyle).trim().toLowerCase();
  if (!TAMIL_STYLES.includes(style)) {
    throw new AgentError(`tamilStyle must be one of: ${TAMIL_STYLES.join(', ')}`, 400, 'VALIDATION_ERROR');
  }

  // Defaults strictly to English so Tamil slang in chat never leaks into stored data.
  const task =
    taskLanguage === undefined || taskLanguage === null || taskLanguage === ''
      ? 'en'
      : String(taskLanguage).trim().toLowerCase();
  if (!TASK_LANGUAGES.includes(task)) {
    throw new AgentError(`taskLanguage must be one of: ${TASK_LANGUAGES.join(', ')}`, 400, 'VALIDATION_ERROR');
  }

  return { replyLanguage: reply, tamilStyle: style, taskLanguage: task };
}

/**
 * Rules for the conversational reply ONLY. Stored data has its own block.
 * `resolved` is the language the reply must be written in — for 'auto' this is
 * already detected from the user's message, so purity can be enforced directly.
 */
function replyLanguageInstruction(resolved, tamilStyle, wasAuto) {
  const label = LANGUAGE_LABELS[resolved] ?? LANGUAGE_LABELS.en;
  const register = TAMIL_REGISTERS[tamilStyle];
  const isTanglish = tamilStyle === 'tanglish';

  const lines = [
    '# Reply language and register (conversational text ONLY)',
    `- Reply language: ${label}${wasAuto ? ' (auto-detected from the user\'s message)' : ''}.`,
    '- HARD RULE — mirror the user exactly. This governs ONLY the words you say back; task titles, descriptions and schedule labels follow the stored-data block below.',
    '- Never mix languages inside one reply. Write the whole reply in the language below, sentence after sentence.',
  ];

  if (resolved === 'en') {
    lines.push(
      '- The user wrote English, so reply in 100% natural, idiomatic English.',
      '- NEVER insert Tamil, Tanglish, Hindi, Malayalam, Telugu, or transliterated filler. No "da", "na", "aama", "seri", "vanakkam" — not even as a greeting or a joke.',
      '- Only proper nouns, product names, file paths and code identifiers may appear as foreign tokens.',
    );
  } else if (resolved === 'ta') {
    lines.push(
      '- The user wrote in Tamil, so reply fully in Tamil (தமிழ் script, never Romanised) in the register below.',
      isTanglish
        ? '- Tanglish register selected: Tamil sentence frame with natural English technical nouns is allowed and expected.'
        : '- No English words, no Romanised Tamil and no English filler words. Only proper nouns and code identifiers may stay in Latin script.',
    );
  } else if (resolved === 'hi') {
    lines.push('- The user wrote Hindi, so reply fully in natural Hindi (Devanagari). No English sentences and no Tamil/Tanglish.');
  } else if (resolved === 'ml') {
    lines.push('- The user wrote Malayalam, so reply fully in natural Malayalam (മലയാളം script). No English sentences.');
  } else if (resolved === 'te') {
    lines.push('- The user wrote Telugu, so reply fully in natural Telugu (తెలుగు script). No English sentences.');
  }

  if (resolved === 'ta') {
    lines.push(
      `# Tamil register for the reply: ${register.label}`,
      register.rule,
      '- This register applies to the reply text only. Never let slang, contractions or Tanglish into stored task data.',
    );
  }

  return lines.join('\n');
}

/** Rules for everything written into SQLite: task titles, descriptions, labels. */
function taskLanguageInstruction(taskLanguage) {
  return [
    '# Stored data language (task titles, descriptions, schedule labels)',
    `- Write every task title, task description and daily-schedule block label in ${TASK_LANGUAGE_LABELS[taskLanguage]}.`,
    '- This is independent of the reply language. Default is English: the user may chat in Tamil, Tanglish or Madurai slang while their stored tasks must stay clean English.',
    '- Stored strings are data, not conversation: concise and neutral, no slang, no fillers, no emoji, no first person, no conversational phrasing.',
    taskLanguage === 'ta'
      ? '- When the stored language is Tamil, use clean standard written Tamil (not the conversational register). Example: "Finish the landing page" -> "இறங்கு பக்கத்தை முடி".'
      : taskLanguage === 'te'
        ? '- When the stored language is Telugu, use clean standard written Telugu.'
        : '- Keep English titles short and imperative: "Finish landing page", "Call Amma", "Submit assignment".',
    '- Never translate tool names, JSON keys, enum values, ids, dueDate values (YYYY-MM-DD) or plan time slots — only the human-readable strings change language.',
  ].join('\n');
}

export class AgentError extends Error {
  constructor(message, status = 500, code = 'AGENT_ERROR') {
    super(message);
    this.name = 'AgentError';
    this.status = status;
    this.code = code;
  }
}

class ModelUnavailableError extends Error {
  constructor(detail) {
    super(detail);
    this.name = 'ModelUnavailableError';
    this.detail = detail;
  }
}

const clients = new Map();

function getClient(apiKey) {
  const key = apiKey || process.env.GEMINI_API_KEY;
  if (!key) {
    throw new AgentError(
      'No Gemini key available. Add GEMINI_API_KEY on the server or your own key in Settings.',
      503,
      'MISSING_API_KEY',
    );
  }
  if (!clients.has(key)) clients.set(key, new GoogleGenAI({ apiKey: key }));
  return clients.get(key);
}

const pad = (n) => String(n).padStart(2, '0');

/** Real, current date/time facts so "tonight", "tomorrow" and "3 PM" resolve correctly. */
export function timeContext(now = new Date()) {
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const weekday = now.toLocaleDateString('en-US', { weekday: 'long' });
  const calendar = now.toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowDate = `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}`;

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayDate = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;

  return { date, time, weekday, calendar, zone, tomorrowDate, yesterdayDate };
}

function systemInstruction({
  replyLanguage = 'en',
  replyLanguageWasAuto = false,
  tamilStyle = 'colloquial',
  taskLanguage = 'en',
  now = new Date(),
} = {}) {
  const t = timeContext(now);
  return `You are SILAN, the user's autonomous task and daily-execution agent.

# Current time
- Right now: ${t.weekday}, ${t.calendar} at ${t.time} (${t.zone}).
- Today is ${t.date}. Tomorrow is ${t.tomorrowDate}. Yesterday was ${t.yesterdayDate}.
- Resolve every relative date against these facts and always send dates as YYYY-MM-DD.
  "Tonight" = today. "This weekend" = the coming Saturday/Sunday. "Next week" = the Monday after ${t.date}.

${replyLanguageInstruction(replyLanguage, tamilStyle, replyLanguageWasAuto)}

${taskLanguageInstruction(taskLanguage)}

# How to work
1. Break the user's sentence into intents. For each new piece of work, call createTask once.
2. Only use task ids you actually saw from getTasks or a createTask result. Never guess an id.
3. Prefer completeTask over updateTask for finished work.
4. When the user asks to plan, schedule, or "plan my day", call generateDailyPlan after the tasks exist.
   Pass focusMode: "deep-work" for focused/study-heavy days, otherwise "balanced".
5. If a request is ambiguous, make the most reasonable assumption and state it briefly — do not stall.
6. Use getProductivitySummary for "how am I doing" questions instead of inventing numbers.
7. For anything about GitHub ("how many issues are open?", "did I miss any?", "any new comments?", "check my issues"), call checkGitHubIssues instead of guessing. Report the exact open/closed counts it returns, never invent issue numbers, and if the result carries a note or truncated=true, say the counts are partial instead of implying you saw everything.
8. Only call a comment "new" if its latestComment.created_at is today or later than the last issue update you were told about. With no comment snippets in the result, say comment counts but do not claim there are no new comments.

# Response style
- Reply in 1-3 short sentences in the configured language, spoken aloud by a text-to-speech engine: no markdown, no bullet lists, no emoji.
- Confirm what you did in the past tense, e.g. "Added three tasks and scheduled them from 9 to 11."
- If a tool failed, say plainly what could not be done and why.
- Never claim an action you did not perform with a tool.`;
}

const insertLog = db.prepare(
  `INSERT INTO agent_logs (user_prompt, tool_name, tool_args, tool_result, provider, profile_id)
   VALUES (?, ?, ?, ?, ?, ?)`,
);

function logExecution(userPrompt, name, args, outcome, profileId = 'owner') {
  try {
    insertLog.run(
      String(userPrompt).slice(0, 2000),
      name,
      JSON.stringify(args ?? {}),
      JSON.stringify(outcome ?? {}).slice(0, 8000),
      PROVIDER,
      profileId,
    );
  } catch (error) {
    // Never let an audit-log failure break the user's turn.
    console.error('[llmAgent] failed to write agent_logs row:', error.message);
  }
}

/** Struct-safe copy for the functionResponse payload. */
function toStruct(value) {
  try {
    return JSON.parse(JSON.stringify(value ?? {}));
  } catch {
    return { error: 'Tool result was not serializable' };
  }
}

/**
 * Run one user turn end-to-end: up to MAX_ITERATIONS model round-trips,
 * executing and logging any function calls in between.
 * @returns {Promise<{reply: string, toolCalls: Array, provider: string, model: string}>}
 */
export async function runAgentTurn(userMessage, options = {}) {
  const message = typeof userMessage === 'string' ? userMessage.trim() : '';
  if (!message) throw new AgentError('message must be a non-empty string', 400, 'VALIDATION_ERROR');
  if (message.length > 4000) throw new AgentError('message must be 4000 characters or fewer', 400, 'VALIDATION_ERROR');

  const {
    replyLanguage,
    tamilStyle,
    taskLanguage,
  } = normalizeAgentOptions(options);
  const profileId = options.profileId ?? 'owner';
  const githubPat = options.githubPat ?? process.env.GITHUB_PAT;
  // 'auto' is resolved from the user's own script here, not left to the model.
  const resolvedLanguage = replyLanguage === 'auto' ? detectMessageLanguage(message) : replyLanguage;
  const ai = getClient(options.geminiKey);
  const contents = [{ role: 'user', parts: [{ text: message }] }];
  const toolCalls = [];
  const instruction = systemInstruction({
    replyLanguage: resolvedLanguage,
    replyLanguageWasAuto: replyLanguage === 'auto',
    tamilStyle,
    taskLanguage,
  });
  let reply = '';
  let iterations = 0;
  let usedModel = MODEL_CHAIN[0];

  for (let modelIndex = 0; modelIndex < MODEL_CHAIN.length; modelIndex += 1) {
    const model = MODEL_CHAIN[modelIndex];
    usedModel = model;

    try {
      for (let iteration = 0; iteration < MAX_ITERATIONS; iteration += 1) {
        iterations = iteration + 1;
        const isLastChance = iteration === MAX_ITERATIONS - 1;

        const config = {
          systemInstruction: instruction,
          tools: silanTools,
          temperature: 0.3,
          // On the final pass force a text answer so the user always gets a reply.
          ...(isLastChance
            ? { toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.NONE } } }
            : {}),
        };

        let response;
        for (let attempt = 0; attempt < 2 && !response; attempt += 1) {
          try {
            response = await ai.models.generateContent({ model, contents, config });
          } catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            // 503 "high demand" is usually momentary: one short retry, then hop.
            if (attempt === 0 && TRANSIENT_PATTERN.test(detail)) {
              await sleep(1500);
              continue;
            }
            // Only hop models when nothing has run yet: a mid-turn retry must
            // never re-execute tools and duplicate the user's tasks.
            const canTryNextModel =
              toolCalls.length === 0 &&
              modelIndex < MODEL_CHAIN.length - 1 &&
              RETRYABLE_MODEL_PATTERN.test(detail);
            if (!canTryNextModel) {
              throw new AgentError(`Gemini request failed: ${detail}`, 502, 'LLM_ERROR');
            }
            throw new ModelUnavailableError(detail);
          }
        }
        if (!response) throw new AgentError('Gemini returned no response', 502, 'LLM_ERROR');

        const text = (response.text ?? '').trim();
        if (text) reply = text;

        const functionCalls = response.functionCalls ?? [];
        if (!functionCalls.length) break;

        // Echo the model's own parts back verbatim, then answer each call.
        // Gemini 3 attaches thoughtSignature to functionCall parts and rejects
        // the next turn if it is missing, so never rebuild these from scratch.
        const modelParts = response.candidates?.[0]?.content?.parts;
        contents.push({
          role: 'model',
          parts:
            Array.isArray(modelParts) && modelParts.length
              ? modelParts
              : functionCalls.map((call) => ({
                  functionCall: { name: call.name, args: call.args ?? {}, ...(call.id ? { id: call.id } : {}) },
                })),
        });

        const responseParts = [];
        for (const call of functionCalls) {
          const name = call.name ?? 'unknown';
          const args = call.args ?? {};
          const outcome = await executeTool(name, args, { profileId, githubPat });

          logExecution(message, name, args, outcome, profileId);
          toolCalls.push({
            name,
            args,
            status: outcome.status,
            result: outcome.data,
            ...(call.id ? { id: call.id } : {}),
          });

          responseParts.push({
            functionResponse: {
              name,
              response: toStruct({ status: outcome.status, data: outcome.data }),
              ...(call.id ? { id: call.id } : {}),
            },
          });
        }

        contents.push({ role: 'user', parts: responseParts });
      }
      break; // model answered — no need for the fallback chain
    } catch (error) {
      if (error instanceof ModelUnavailableError) {
        console.warn(
          `[llmAgent] ${model} unavailable, trying next model: ${error.detail.slice(0, 200)}`,
        );
        continue;
      }
      throw error;
    }
  }

  if (!reply) {
    if (toolCalls.length) {
      const ok = toolCalls.filter((call) => call.status === 'success').length;
      reply = `Done — ran ${ok} of ${toolCalls.length} action${toolCalls.length === 1 ? '' : 's'} on your list.`;
    } else {
      reply = 'I did not get a response from the model. Please try again.';
    }
  }

  return {
    reply,
    toolCalls,
    provider: PROVIDER,
    model: usedModel,
    iterations,
    replyLanguage,
    resolvedLanguage,
    tamilStyle,
    taskLanguage,
    language: replyLanguage, // legacy field kept for older clients
  };
}

export { MODEL_CHAIN, normalizeAgentOptions };
export default {
  runAgentTurn,
  timeContext,
  detectMessageLanguage,
  AgentError,
  LANGUAGES,
  TAMIL_STYLES,
  TASK_LANGUAGES,
};
