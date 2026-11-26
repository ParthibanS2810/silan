// Natural neural TTS via Microsoft Edge voices (no API key, free).
// Mounted by index.js as: app.use('/api', ttsRoutes)
//   POST /api/tts        { text, language?, voice? } -> audio/mpeg
//   GET  /api/tts/voices -> persona → voice mapping per language
import { Router } from 'express';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const router = Router();

const MAX_CHARS = 1200;
const LANGUAGES = ['en', 'ta', 'te', 'hi', 'ml'];

// Conversational delivery for every voice: a touch slower than default, not sluggish.
const PROSODY = { rate: '-5%', pitch: '-1Hz' };

const TAMIL_RE = /[\u0B80-\u0BFF]/;

/**
 * Turn model output into something a voice should actually read: strip markdown
 * syntax, flatten link/image markup, and place short pauses at punctuation and
 * line breaks so sentences never run together.
 */
export function prepareSpeechText(raw) {
  let speech = String(raw ?? '')
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```/g, ' '))
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s*/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/(^|\s)[-*+]\s+/g, '$1')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*_]{3,}\s*$/gm, ' ')
    .replace(/[—–]/g, ', ')
    .replace(/[*_#`]/g, '')
    // Space after punctuation (skips decimals and clock times like 3.5 / 9:00).
    .replace(/([.!?,;:])(?=[^\s\d])/g, '$1 ')
    // Line breaks become sentence pauses rather than one long run-on.
    .replace(/\s*\n+\s*/g, '. ')
    .replace(/\.\s*\./g, '.')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (speech && !/[.!?]$/.test(speech)) speech = `${speech}.`;
  return speech;
}

/** Warm female / calm male neural voice per language. */
export const PERSONA_VOICES = {
  en: { female: 'en-IN-NeerjaNeural', male: 'en-IN-PrabhatNeural' },
  ta: { female: 'ta-IN-PallaviNeural', male: 'ta-IN-ValluvarNeural' },
  te: { female: 'te-IN-ShrutiNeural', male: 'te-IN-MohanNeural' },
  hi: { female: 'hi-IN-SwaraNeural', male: 'hi-IN-MadhurNeural' },
  ml: { female: 'ml-IN-SobhanaNeural', male: 'ml-IN-MidhunNeural' },
};

const PERSONA_LABELS = {
  female: 'Pallavi / Neerja (Warm Female)',
  male: 'Valluvar / Prabhat (Calm Male)',
};

const SCRIPT_PATTERNS = [
  { language: 'ta', re: /[\u0B80-\u0BFF]/ },
  { language: 'hi', re: /[\u0900-\u097F]/ },
  { language: 'ml', re: /[\u0D00-\u0D7F]/ },
  { language: 'te', re: /[\u0C00-\u0C7F]/ },
];

/** Which language is this text actually written in? */
function detectLanguage(text) {
  for (const { language, re } of SCRIPT_PATTERNS) {
    if (re.test(text)) return language;
  }
  return 'en';
}

function resolveVoice({ language, persona }) {
  const code = LANGUAGES.includes(language) ? language : detectLanguage('');
  const voices = PERSONA_VOICES[code] ?? PERSONA_VOICES.en;
  return { code, voice: voices[persona] ?? voices.female };
}

router.get('/tts/voices', (req, res) => {
  res.json({
    personas: Object.entries(PERSONA_LABELS).map(([value, label]) => ({ value, label })),
    languages: PERSONA_VOICES,
    provider: 'msedge-tts',
    maxChars: MAX_CHARS,
  });
});

router.post('/tts', async (req, res) => {
  const text = String(req.body?.text ?? '').trim();
  if (!text) {
    return res.status(400).json({ error: 'text is required', code: 'VALIDATION_ERROR' });
  }
  if (text.length > MAX_CHARS) {
    return res.status(400).json({
      error: `text must be ${MAX_CHARS} characters or fewer`,
      code: 'VALIDATION_ERROR',
    });
  }

  const requested = String(req.body?.language ?? 'auto').trim().toLowerCase();

  // Tamil script always wins: an English voice must never attempt Tamil words,
  // even when the caller asked for 'en' or left it on 'auto'.
  const language = TAMIL_RE.test(text)
    ? 'ta'
    : LANGUAGES.includes(requested)
      ? requested
      : LANGUAGES.includes(detectLanguage(text))
        ? detectLanguage(text)
        : 'en';
  const persona = req.body?.voice === 'male' ? 'male' : 'female';
  const { voice } = resolveVoice({ language, persona });

  const speech = prepareSpeechText(text);
  if (!speech) {
    return res.status(400).json({
      error: 'text contained no speakable content',
      code: 'VALIDATION_ERROR',
    });
  }

  try {
    const tts = new MsEdgeTTS();
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(speech, PROSODY);

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Silan-Voice', voice);
    res.setHeader('X-Silan-Language', language);
    res.setHeader('X-Silan-Prosody', `rate=${PROSODY.rate}, pitch=${PROSODY.pitch}`);

    // Stop synthesising if the client disconnects (audio element paused/seeked).
    req.on('close', () => {
      if (!audioStream.destroyed) audioStream.destroy();
    });

    audioStream.on('error', (error) => {
      console.error('[tts] stream error:', error.message);
      if (!res.headersSent) {
        res.status(502).json({ error: 'Speech synthesis failed', code: 'TTS_ERROR' });
      } else {
        res.destroy();
      }
    });

    audioStream.pipe(res);
  } catch (error) {
    console.error('[tts] synthesis failed:', error.message);
    if (!res.headersSent) {
      res.status(502).json({
        error: `Speech synthesis failed: ${error.message}`,
        code: 'TTS_ERROR',
      });
    }
  }
});

export default router;
