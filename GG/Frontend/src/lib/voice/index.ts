// Voice I/O module (features/voice.md → "Voice I/O Module (frontend)"; task 033, D6KELE-20).
// A UI-free wrapper around the browser Web Speech API for the AI Tutor's voice mode (D6KELE-31).
// No React, no copy (`t()`), no network requests and no audio recording: the browser turns speech
// into text, and only text ever reaches LangMatch's server.
export { isSttSupported, startListening, stopListening, onSilence, onError, type ListeningResult } from './recognition';
export { isTtsSupported, speak, cancelSpeech, primeSpeech } from './synthesis';
export { speechLangFor, VoiceError, type SpeechLang, type VoiceErrorCode } from './voiceUtils';
