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

let client = null;

function getClient() {
  if (!process.env.GEMINI_API_KEY) {
    throw new AgentError(
      'GEMINI_API_KEY is not set. Add it to server/.env and restart the server.',
      503,
      'MISSING_API_KEY',
    );
  }
  if (!client) {
    client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  }
  return client;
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

function systemInstruction(now = new Date()) {
  const t = timeContext(now);
  return `You are SILAN, the user's autonomous task and daily-execution agent.

# Current time
- Right now: ${t.weekday}, ${t.calendar} at ${t.time} (${t.zone}).
- Today is ${t.date}. Tomorrow is ${t.tomorrowDate}. Yesterday was ${t.yesterdayDate}.
- Resolve every relative date against these facts and always send dates as YYYY-MM-DD.
  "Tonight" = today. "This weekend" = the coming Saturday/Sunday. "Next week" = the Monday after ${t.date}.

# How to work
1. Break the user's sentence into intents. For each new piece of work, call createTask once.
2. Only use task ids you actually saw from getTasks or a createTask result. Never guess an id.
3. Prefer completeTask over updateTask for finished work.
4. When the user asks to plan, schedule, or "plan my day", call generateDailyPlan after the tasks exist.
   Pass focusMode: "deep-work" for focused/study-heavy days, otherwise "balanced".
5. If a request is ambiguous, make the most reasonable assumption and state it briefly — do not stall.
6. Use getProductivitySummary for "how am I doing" questions instead of inventing numbers.

# Response style
- Reply in 1-3 short sentences, spoken aloud by a text-to-speech engine: no markdown, no bullet lists, no emoji.
- Confirm what you did in the past tense, e.g. "Added three tasks and scheduled them from 9 to 11."
- If a tool failed, say plainly what could not be done and why.
- Never claim an action you did not perform with a tool.`;
}

const insertLog = db.prepare(
  `INSERT INTO agent_logs (user_prompt, tool_name, tool_args, tool_result, provider)
   VALUES (?, ?, ?, ?, ?)`,
);

function logExecution(userPrompt, name, args, outcome) {
  try {
    insertLog.run(
      String(userPrompt).slice(0, 2000),
      name,
      JSON.stringify(args ?? {}),
      JSON.stringify(outcome ?? {}).slice(0, 8000),
      PROVIDER,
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
export async function runAgentTurn(userMessage) {
  const message = typeof userMessage === 'string' ? userMessage.trim() : '';
  if (!message) throw new AgentError('message must be a non-empty string', 400, 'VALIDATION_ERROR');
  if (message.length > 4000) throw new AgentError('message must be 4000 characters or fewer', 400, 'VALIDATION_ERROR');

  const ai = getClient();
  const contents = [{ role: 'user', parts: [{ text: message }] }];
  const toolCalls = [];
  const instruction = systemInstruction();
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
          const outcome = executeTool(name, args);

          logExecution(message, name, args, outcome);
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

  return { reply, toolCalls, provider: PROVIDER, model: usedModel, iterations };
}

export { MODEL_CHAIN };
export default { runAgentTurn, timeContext, AgentError };
