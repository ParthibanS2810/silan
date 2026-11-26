import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

// Browser-native voice: no API keys, no paid STT/TTS.
const SpeechRecognitionImpl =
  typeof window === 'undefined' ? undefined : window.SpeechRecognition || window.webkitSpeechRecognition;

const SynthesisImpl = typeof window === 'undefined' ? undefined : window.speechSynthesis;

const AUTOSPEAK_KEY = 'silan.autospeak';
const VOICE_KEY = 'silan.voice';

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

/**
 * Speech-to-text (SpeechRecognition) + text-to-speech (SpeechSynthesis).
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

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
  }, []);

  const startListening = useCallback((onFinal) => {
    if (!SpeechRecognitionImpl) {
      setSttError('This browser cannot listen. Use the keyboard and the mic-free fallback.');
      return;
    }
    if (recognitionRef.current) return;

    setSttError(null);
    setInterim('');
    // A composer can route its own transcript without re-creating the hook.
    sessionCallbackRef.current = typeof onFinal === 'function' ? onFinal : null;

    const recognition = new SpeechRecognitionImpl();
    recognition.lang = navigator.language?.toLowerCase().startsWith('ta') ? navigator.language : 'en-IN';
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setListening(true);
      setSttError(null);
    };

    recognition.onresult = (event) => {
      let finalText = '';
      let interimText = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result.isFinal) finalText += result[0].transcript;
        else interimText += result[0].transcript;
      }
      setInterim(interimText.trim());
      const cleaned = finalText.trim();
      if (cleaned) {
        setInterim('');
        (sessionCallbackRef.current ?? callbackRef.current)?.(cleaned);
      }
    };

    recognition.onerror = (event) => {
      const message = messageForRecognitionError(event.error);
      if (message) setSttError(message);
      setListening(false);
      setInterim('');
    };

    recognition.onend = () => {
      setListening(false);
      setInterim('');
      sessionCallbackRef.current = null;
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (error) {
      recognitionRef.current = null;
      setListening(false);
      setSttError(error instanceof Error ? error.message : 'Could not start the microphone.');
    }
  }, []);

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
  const speakIfEnabled = useCallback(
    (text) => (autoSpeakRef.current ? speak(text) : false),
    [speak],
  );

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
