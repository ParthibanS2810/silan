import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { languageCode } from '../lib/languages.js';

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

/** Prefer a voice that actually speaks the selected language. */
function pickVoiceForLanguage(voices, bcp47) {
  const prefix = String(bcp47 ?? '').split('-')[0].toLowerCase();
  return (
    voices.find((voice) => voice.lang?.toLowerCase() === String(bcp47).toLowerCase()) ||
    voices.find((voice) => voice.lang?.toLowerCase().startsWith(prefix)) ||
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
export function useVoice({
  onFinalTranscript,
  onTranscriptChange,
  language = 'auto',
  ttsPersona = 'female',
} = {}) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  // Finals + interim for the whole session. Kept after the mic stops so callers
  // can render it without ever flashing an empty box.
  const [liveTranscript, setLiveTranscript] = useState('');
  const [sttError, setSttError] = useState(null);
  const [speaking, setSpeaking] = useState(false);
  const [ttsError, setTtsError] = useState(null);
  const [voices, setVoices] = useState([]);
  const [autoSpeak, setAutoSpeakState] = useState(() => readStored(AUTOSPEAK_KEY, 'true') === 'true');
  const [voiceName, setVoiceNameState] = useState(() => readStored(VOICE_KEY, ''));

  const recognitionRef = useRef(null);
  const callbackRef = useRef(onFinalTranscript);
  const sessionCallbackRef = useRef(null);
  const changeCallbackRef = useRef(onTranscriptChange);
  const sessionChangeCallbackRef = useRef(null);
  const voiceNameRef = useRef(voiceName);
  const voicesRef = useRef(voices);
  const autoSpeakRef = useRef(autoSpeak);
  const languageRef = useRef(language);
  const personaRef = useRef(ttsPersona);
  const remoteAudioRef = useRef(null);
  const remoteUrlRef = useRef(null);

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
    changeCallbackRef.current = onTranscriptChange;
    voiceNameRef.current = voiceName;
    voicesRef.current = voices;
    autoSpeakRef.current = autoSpeak;
    languageRef.current = language;
    personaRef.current = ttsPersona;
  }, [onFinalTranscript, onTranscriptChange, voiceName, voices, autoSpeak, language, ttsPersona]);

  const sttSupported = Boolean(SpeechRecognitionImpl);
  const ttsSupported = Boolean(SynthesisImpl);

  useEffect(() => {
    if (!SynthesisImpl) return undefined;

    const load = () => {
      // Keep "" (Automatic) so speak() can match the selected language.
      setVoices(SynthesisImpl.getVoices() ?? []);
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
      if (remoteAudioRef.current) {
        remoteAudioRef.current.pause();
        remoteAudioRef.current = null;
      }
      if (remoteUrlRef.current) {
        URL.revokeObjectURL(remoteUrlRef.current);
        remoteUrlRef.current = null;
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

  /**
   * Hand the accumulated finals + latest interim to the caller, once.
   * `liveTranscript` is deliberately NOT cleared: the caller's input already
   * shows this exact text and anything else would blank the box on stop.
   */
  const commitTranscript = useCallback(() => {
    const transcript = joinTranscript(finalBufferRef.current, interimRef.current);

    finalBufferRef.current = '';
    interimRef.current = '';
    lastFinalIndexRef.current = -1;
    setInterim('');
    if (transcript) setLiveTranscript(transcript);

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
    sessionCallbackRef.current = null;
    sessionChangeCallbackRef.current = null;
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
    // Overridden per start from the selected language (see startListening).
    recognition.lang = languageCode(languageRef.current);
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

      const live = joinTranscript(finalBufferRef.current, interimText);
      interimRef.current = interimText;
      setInterim(interimText);
      setLiveTranscript(live);
      // Push every update so the composer's input mirrors speech live.
      (sessionChangeCallbackRef.current ?? changeCallbackRef.current)?.(live);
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
    (options) => {
      if (!SpeechRecognitionImpl) {
        setSttError('This browser cannot listen. Use the keyboard and the mic-free fallback.');
        return;
      }
      // Already listening: the button is in "stop" mode, ignore double taps.
      if (activeRef.current) return;

      // Accept a bare callback (legacy) or { onFinalTranscript, onTranscriptChange }
      // so a composer can stream live words into its own input.
      const finalHandler = typeof options === 'function' ? options : options?.onFinalTranscript;
      const changeHandler = typeof options === 'function' ? null : options?.onTranscriptChange;
      sessionCallbackRef.current = typeof finalHandler === 'function' ? finalHandler : null;
      sessionChangeCallbackRef.current = typeof changeHandler === 'function' ? changeHandler : null;

      finalBufferRef.current = '';
      interimRef.current = '';
      lastFinalIndexRef.current = -1;
      emptyRestartsRef.current = 0;
      fatalErrorRef.current = false;
      manualStopRef.current = false;
      setSttError(null);
      setInterim('');
      setLiveTranscript('');

      const recognition = ensureRecognition();
      recognition.lang = options?.lang ?? languageCode(languageRef.current);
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

  const stopRemoteAudio = useCallback(() => {
    const audio = remoteAudioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      remoteAudioRef.current = null;
    }
    if (remoteUrlRef.current) {
      URL.revokeObjectURL(remoteUrlRef.current);
      remoteUrlRef.current = null;
    }
    setSpeaking(false);
  }, []);

  const stopSpeaking = useCallback(() => {
    stopRemoteAudio();
    SynthesisImpl?.cancel();
    setSpeaking(false);
  }, [stopRemoteAudio]);

  /** Browser speechSynthesis — only used when the neural endpoint is unavailable. */
  const speakWithBrowser = useCallback((text) => {
    const clean = String(text ?? '').trim();
    if (!SynthesisImpl || !clean) return false;

    SynthesisImpl.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    const explicit = voicesRef.current.find((candidate) => candidate.name === voiceNameRef.current);
    const voice = explicit ?? pickVoiceForLanguage(voicesRef.current, languageCode(languageRef.current));
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang ?? languageCode(languageRef.current);
    utterance.rate = 1.02;
    utterance.pitch = 1;
    utterance.volume = 1;

    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);

    SynthesisImpl.speak(utterance);
    return true;
  }, []);

  /**
   * Natural neural speech via POST /api/tts, played through an HTML5 Audio
   * element. Falls back to the browser voice only when the endpoint is
   * unreachable (offline) or synthesis fails.
   */
  const speak = useCallback(
    async (text) => {
      const clean = String(text ?? '').trim();
      if (!clean) return false;

      stopRemoteAudio();
      SynthesisImpl?.cancel();
      setTtsError(null);

      try {
        const blob = await api.tts({
          text: clean,
          language: languageRef.current,
          voice: personaRef.current,
        });
        if (!blob || blob.size === 0) throw new Error('empty audio');

        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        // Native speed — the server already paces the neural voice.
        audio.playbackRate = 1.0;
        audio.preservesPitch = true;
        remoteAudioRef.current = audio;
        remoteUrlRef.current = url;

        audio.onplay = () => setSpeaking(true);
        audio.onended = () => stopRemoteAudio();
        audio.onerror = () => {
          stopRemoteAudio();
          speakWithBrowser(clean);
        };

        await audio.play();
        setTtsError(null);
        return true;
      } catch (error) {
        const message = error?.message ?? 'Speech synthesis failed';
        // Only a genuinely unreachable endpoint should fall back silently-ish;
        // a real API error is surfaced instead of pretending the robot voice is fine.
        const unreachable =
          error?.code === 'TTS_UNREACHABLE' ||
          error?.name === 'TypeError' ||
          error?.status === 502 ||
          error?.status === 503 ||
          /failed to fetch|network|unreachable/i.test(message);

        if (unreachable) {
          setTtsError(`${message} Falling back to the browser voice.`);
          return speakWithBrowser(clean);
        }

        setTtsError(`Neural voice failed: ${message}`);
        return false;
      }
    },
    [speakWithBrowser, stopRemoteAudio],
  );

  /** Speak only when the user has auto-speak enabled. */
  const speakIfEnabled = useCallback((text) => (autoSpeakRef.current ? speak(text) : false), [speak]);

  return useMemo(
    () => ({
      sttSupported,
      ttsSupported,
      listening,
      interim,
      liveTranscript,
      sttError,
      speaking,
      ttsError,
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
      liveTranscript,
      sttError,
      speaking,
      ttsError,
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
