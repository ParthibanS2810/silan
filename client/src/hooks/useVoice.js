import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

// Browser-native voice: no API keys, no paid STT/TTS.
const SpeechRecognitionImpl =
  typeof window === 'undefined' ? undefined : window.SpeechRecognition || window.webkitSpeechRecognition;

const SynthesisImpl = typeof window === 'undefined' ? undefined : window.speechSynthesis;

const AUTOSPEAK_KEY = 'silan.autospeak';
const VOICE_KEY = 'silan.voice';

/** How long the user may pause (mid-thought) before the command is committed. */
const SILENCE_MS = 3500;
/** Pause after an engine-initiated `end` before resuming the mic. */
const RESTART_DELAY_MS = 200;
/** Consecutive restarts with no speech at all before we give up. */
const MAX_EMPTY_RESTARTS = 6;

/** Errors that mean "the mic will not come back" — never auto-restart these. */
const FATAL_ERRORS = new Set(['not-allowed', 'service-not-allowed', 'audio-capture']);

function readStored(key, fallback) {
  try {
    const value = window.localStorage.getItem(key);
    return value === null ? fallback : value;
  } catch {
    return fallback;
  }
}

function writeStored(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Private-mode Safari can refuse storage; voice settings just won't persist.
  }
}

function messageForRecognitionError(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission was blocked. Allow it in the browser settings to speak your commands.';
    case 'no-speech':
      return 'I did not hear anything. Tap the mic and try again.';
    case 'audio-capture':
      return 'No microphone was found on this device.';
    case 'network':
      return 'Speech recognition needs a network connection in this browser.';
    case 'aborted':
      return '';
    default:
      return `Speech recognition stopped (${code}). Type your command instead.`;
  }
}

function pickDefaultVoice(voices) {
  return (
    voices.find((voice) => /^en-IN/i.test(voice.lang)) ||
    voices.find((voice) => /^en-GB/i.test(voice.lang)) ||
    voices.find((voice) => /^en/i.test(voice.lang)) ||
    voices[0] ||
    null
  );
}

/** Join transcript fragments without doubling spaces or emitting "undefined". */
function joinTranscript(first, second) {
  return [first, second]
    .map((part) => String(part ?? '').trim())
    .filter(Boolean)
    .join(' ');
}

/**
 * Speech-to-text (SpeechRecognition) + text-to-speech (SpeechSynthesis).
 *
 * One recognition instance lives for the whole session (recreating it on every
 * toggle was cutting transcripts short). `continuous` keeps the mic open while
 * the user thinks, finals accumulate into a buffer, and a 3.5s silence debounce
 * commits the whole command at once. Android Chrome and iOS Safari still fire
 * `end` on short pauses even with `continuous = true`, so `onend` resumes the
 * same instance unless the user stopped it or the debounce already committed.
 *
 * On browsers without recognition (notably iOS Safari) `sttSupported` is false
 * so callers can hide the mic while keeping TTS and typing fully usable.
 */
export function useVoice({ onFinalTranscript } = {}) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [sttError, setSttError] = useState(null);
  const [speaking, setSpeaking] = useState(false);
  const [voices, setVoices] = useState([]);
  const [autoSpeak, setAutoSpeakState] = useState(() => readStored(AUTOSPEAK_KEY, 'true') === 'true');
  const [voiceName, setVoiceNameState] = useState(() => readStored(VOICE_KEY, ''));

  const recognitionRef = useRef(null);
  const callbackRef = useRef(onFinalTranscript);
  const sessionCallbackRef = useRef(null);
  const voiceNameRef = useRef(voiceName);
  const voicesRef = useRef(voices);
  const autoSpeakRef = useRef(autoSpeak);

  // Session state for the recognition loop.
  const finalBufferRef = useRef('');
  const interimRef = useRef('');
  const lastFinalIndexRef = useRef(-1);
  const activeRef = useRef(false);
  const manualStopRef = useRef(false);
  const fatalErrorRef = useRef(false);
  const emptyRestartsRef = useRef(0);
  const silenceTimerRef = useRef(null);
  const restartTimerRef = useRef(null);

  // Keep the latest values available to long-lived callbacks without reading
  // refs during render.
  useEffect(() => {
    callbackRef.current = onFinalTranscript;
    voiceNameRef.current = voiceName;
    voicesRef.current = voices;
    autoSpeakRef.current = autoSpeak;
  }, [onFinalTranscript, voiceName, voices, autoSpeak]);

  const sttSupported = Boolean(SpeechRecognitionImpl);
  const ttsSupported = Boolean(SynthesisImpl);

  useEffect(() => {
    if (!SynthesisImpl) return undefined;

    const load = () => {
      const list = SynthesisImpl.getVoices() ?? [];
      setVoices(list);
      if (!voiceNameRef.current && list.length) {
        const preferred = pickDefaultVoice(list);
        if (preferred) {
          setVoiceNameState(preferred.name);
          voiceNameRef.current = preferred.name;
        }
      }
    };

    load();
    SynthesisImpl.addEventListener?.('voiceschanged', load);
    return () => SynthesisImpl.removeEventListener?.('voiceschanged', load);
  }, []);

  useEffect(() => {
    return () => {
      activeRef.current = false;
      manualStopRef.current = true;
      clearTimeout(silenceTimerRef.current);
      clearTimeout(restartTimerRef.current);
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      SynthesisImpl?.cancel();
    };
  }, []);

  const setAutoSpeak = useCallback((next) => {
    const value = Boolean(next);
    setAutoSpeakState(value);
    writeStored(AUTOSPEAK_KEY, value);
    if (!value) SynthesisImpl?.cancel();
  }, []);

  const setVoiceName = useCallback((name) => {
    setVoiceNameState(name);
    writeStored(VOICE_KEY, name);
  }, []);

  const clearSilenceTimer = useCallback(() => {
    clearTimeout(silenceTimerRef.current);
    silenceTimerRef.current = null;
  }, []);

  /** Hand the accumulated finals + latest interim to the caller, once. */
  const commitTranscript = useCallback(() => {
    const transcript = joinTranscript(finalBufferRef.current, interimRef.current);

    finalBufferRef.current = '';
    interimRef.current = '';
    lastFinalIndexRef.current = -1;
    setInterim('');

    if (transcript) (sessionCallbackRef.current ?? callbackRef.current)?.(transcript);
    return transcript;
  }, []);

  /** End the session for good: stop the engine and submit what we have. */
  const finishSession = useCallback(() => {
    if (!activeRef.current) return;
    activeRef.current = false;
    // Set before stop() so the resulting onend does not resurrect the mic.
    manualStopRef.current = true;
    clearSilenceTimer();
    clearTimeout(restartTimerRef.current);
    try {
      recognitionRef.current?.stop();
    } catch {
      // already stopped
    }
    setListening(false);
    commitTranscript();
  }, [clearSilenceTimer, commitTranscript]);

  /** Any speech restarts the silence window. */
  const armSilenceTimer = useCallback(() => {
    clearSilenceTimer();
    silenceTimerRef.current = setTimeout(() => {
      silenceTimerRef.current = null;
      finishSession();
    }, SILENCE_MS);
  }, [clearSilenceTimer, finishSession]);

  /** Create the single recognition instance once and wire its handlers. */
  const ensureRecognition = useCallback(() => {
    if (recognitionRef.current) return recognitionRef.current;

    const recognition = new SpeechRecognitionImpl();
    recognition.lang = navigator.language?.toLowerCase().startsWith('ta') ? navigator.language : 'en-IN';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      // Each engine start delivers a fresh results list, so restart index
      // bookkeeping or the first final after an auto-restart is dropped.
      lastFinalIndexRef.current = -1;
      setListening(true);
      setSttError(null);
    };

    recognition.onresult = (event) => {
      emptyRestartsRef.current = 0;
      let interimText = '';

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const segment = result[0]?.transcript ?? '';

        if (result.isFinal) {
          // Guard against the same final result arriving twice.
          if (index > lastFinalIndexRef.current) {
            lastFinalIndexRef.current = index;
            if (segment.trim()) {
              finalBufferRef.current = joinTranscript(finalBufferRef.current, segment);
            }
          }
        } else {
          interimText = joinTranscript(interimText, segment);
        }
      }

      interimRef.current = interimText;
      setInterim(interimText);
      armSilenceTimer();
    };

    recognition.onerror = (event) => {
      const code = event.error;
      if (FATAL_ERRORS.has(code)) {
        fatalErrorRef.current = true;
        activeRef.current = false;
        manualStopRef.current = true;
        clearSilenceTimer();
        clearTimeout(restartTimerRef.current);
        setListening(false);
      }
      const message = messageForRecognitionError(code);
      if (message) setSttError(message);
    };

    recognition.onend = () => {
      setListening(false);

      // Explicit stop, fatal error, or the debounce already fired: stay ended.
      if (!activeRef.current || manualStopRef.current || fatalErrorRef.current) return;

      if (emptyRestartsRef.current >= MAX_EMPTY_RESTARTS) {
        activeRef.current = false;
        manualStopRef.current = true;
        clearSilenceTimer();
        setSttError(
          'The microphone keeps dropping without hearing anything. Tap the mic to try again.',
        );
        commitTranscript();
        return;
      }

      emptyRestartsRef.current += 1;
      clearTimeout(restartTimerRef.current);
      // Android/iOS end the session on a short pause: resume the same instance.
      restartTimerRef.current = setTimeout(() => {
        if (!activeRef.current || manualStopRef.current || fatalErrorRef.current) return;
        try {
          recognition.start();
        } catch {
          activeRef.current = false;
          manualStopRef.current = true;
          clearSilenceTimer();
          setSttError('The microphone could not be restarted. Tap the mic to try again.');
          commitTranscript();
        }
      }, RESTART_DELAY_MS);
    };

    recognitionRef.current = recognition;
    return recognition;
  }, [armSilenceTimer, clearSilenceTimer, commitTranscript]);

  const stopListening = useCallback(() => {
    finishSession();
  }, [finishSession]);

  const startListening = useCallback(
    (onFinal) => {
      if (!SpeechRecognitionImpl) {
        setSttError('This browser cannot listen. Use the keyboard and the mic-free fallback.');
        return;
      }
      // Already listening: the button is in "stop" mode, ignore double taps.
      if (activeRef.current) return;

      // A composer can route its own transcript without re-creating the hook.
      sessionCallbackRef.current = typeof onFinal === 'function' ? onFinal : null;

      finalBufferRef.current = '';
      interimRef.current = '';
      lastFinalIndexRef.current = -1;
      emptyRestartsRef.current = 0;
      fatalErrorRef.current = false;
      manualStopRef.current = false;
      setSttError(null);
      setInterim('');

      const recognition = ensureRecognition();
      activeRef.current = true;

      try {
        recognition.start();
      } catch (error) {
        activeRef.current = false;
        manualStopRef.current = true;
        setListening(false);
        setSttError(error instanceof Error ? error.message : 'Could not start the microphone.');
      }
    },
    [ensureRecognition],
  );

  const stopSpeaking = useCallback(() => {
    SynthesisImpl?.cancel();
    setSpeaking(false);
  }, []);

  const speak = useCallback((text) => {
    const clean = String(text ?? '').trim();
    if (!SynthesisImpl || !clean) return false;

    SynthesisImpl.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    const voice = voicesRef.current.find((candidate) => candidate.name === voiceNameRef.current);
    if (voice) utterance.voice = voice;
    utterance.rate = 1.02;
    utterance.pitch = 1;
    utterance.volume = 1;

    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);

    SynthesisImpl.speak(utterance);
    return true;
  }, []);

  /** Speak only when the user has auto-speak enabled. */
  const speakIfEnabled = useCallback((text) => (autoSpeakRef.current ? speak(text) : false), [speak]);

  return useMemo(
    () => ({
      sttSupported,
      ttsSupported,
      listening,
      interim,
      sttError,
      speaking,
      voices,
      autoSpeak,
      voiceName,
      startListening,
      stopListening,
      speak,
      speakIfEnabled,
      stopSpeaking,
      setAutoSpeak,
      setVoiceName,
    }),
    [
      sttSupported,
      ttsSupported,
      listening,
      interim,
      sttError,
      speaking,
      voices,
      autoSpeak,
      voiceName,
      startListening,
      stopListening,
      speak,
      speakIfEnabled,
      stopSpeaking,
      setAutoSpeak,
      setVoiceName,
    ],
  );
}

export default useVoice;
