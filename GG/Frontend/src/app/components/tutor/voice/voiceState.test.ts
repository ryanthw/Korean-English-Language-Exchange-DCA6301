// Unit tests for the tutor's voice-control rules (task 075, D6KELE-81).
import { describe, expect, it } from 'vitest';
import {
  estimatedSpeechEnd,
  initialMicState,
  MAX_MESSAGE_LENGTH,
  micStateAfterError,
  micStateAfterSuccess,
  NETWORK_FAILURES_TO_BLOCK,
  shouldAutoEnableVoice,
  voiceMessageContent,
  type MicState,
} from './voiceState';

const ready = (): MicState => Object.freeze({ blocked: null, networkFailures: 0 }) as MicState;

describe('initialMicState', () => {
  it('blocks the mic when speech recognition is unsupported, even without a language', () => {
    expect(initialMicState({ sttSupported: false, hasLanguage: false })).toEqual({ blocked: 'unsupported', networkFailures: 0 });
    expect(initialMicState({ sttSupported: false, hasLanguage: true })).toEqual({ blocked: 'unsupported', networkFailures: 0 });
  });

  it('blocks the mic when the session has no known language', () => {
    expect(initialMicState({ sttSupported: true, hasLanguage: false })).toEqual({ blocked: 'no-language', networkFailures: 0 });
  });

  it('leaves the mic usable otherwise', () => {
    expect(initialMicState({ sttSupported: true, hasLanguage: true })).toEqual({ blocked: null, networkFailures: 0 });
  });
});

describe('micStateAfterError', () => {
  it.each(['unsupported', 'permission-denied', 'audio-capture'] as const)('blocks the mic on %s', (code) => {
    const before = ready();
    const { state, message } = micStateAfterError(before, code);
    expect(state).toEqual({ blocked: code, networkFailures: 0 });
    expect(message).toBe(code);
    expect(before).toEqual({ blocked: null, networkFailures: 0 }); // input not mutated
  });

  it('asks to retry after one network error, and blocks after two in a row', () => {
    expect(NETWORK_FAILURES_TO_BLOCK).toBe(2);
    const first = micStateAfterError(ready(), 'network');
    expect(first).toEqual({ state: { blocked: null, networkFailures: 1 }, message: 'networkRetry' });

    const second = micStateAfterError(first.state, 'network');
    expect(second).toEqual({ state: { blocked: 'network', networkFailures: 2 }, message: 'network' });
  });

  it('starts counting network errors again after a successful transcript', () => {
    const first = micStateAfterError(ready(), 'network');
    const afterSuccess = micStateAfterSuccess(first.state);
    expect(afterSuccess).toEqual({ blocked: null, networkFailures: 0 });

    const again = micStateAfterError(afterSuccess, 'network');
    expect(again).toEqual({ state: { blocked: null, networkFailures: 1 }, message: 'networkRetry' });
  });

  it('keeps the state and says "didn\'t catch that" on no-speech', () => {
    const before = ready();
    const { state, message } = micStateAfterError(before, 'no-speech');
    expect(state).toBe(before);
    expect(message).toBe('didntCatch');
  });

  it('keeps the state and shows a generic mic error on aborted', () => {
    const before = ready();
    const { state, message } = micStateAfterError(before, 'aborted');
    expect(state).toBe(before);
    expect(message).toBe('micError');
  });
});

describe('micStateAfterSuccess', () => {
  it('returns the same state when there were no network errors', () => {
    const before = ready();
    expect(micStateAfterSuccess(before)).toBe(before);
  });

  it('resets the network error count without touching the input', () => {
    const before = Object.freeze({ blocked: null, networkFailures: 1 }) as MicState;
    expect(micStateAfterSuccess(before)).toEqual({ blocked: null, networkFailures: 0 });
    expect(before.networkFailures).toBe(1);
  });
});

describe('voiceMessageContent', () => {
  it('returns null when nothing was heard', () => {
    expect(voiceMessageContent('')).toBeNull();
    expect(voiceMessageContent('   \n ')).toBeNull();
  });

  it('trims the transcript', () => {
    expect(voiceMessageContent('  hello there  ')).toBe('hello there');
  });

  it('keeps exactly the server limit and cuts anything longer', () => {
    expect(MAX_MESSAGE_LENGTH).toBe(1000);
    expect(voiceMessageContent('a'.repeat(1000))).toBe('a'.repeat(1000));
    expect(voiceMessageContent('a'.repeat(1001))).toBe('a'.repeat(1000));
  });

  it('counts Korean and emoji as one character each', () => {
    expect(voiceMessageContent('가'.repeat(1001))).toBe('가'.repeat(1000));
    const emoji = voiceMessageContent('😀'.repeat(1001));
    expect(Array.from(emoji ?? '').length).toBe(1000);
  });

  it('trims a space left at the end of the cut', () => {
    expect(voiceMessageContent(`${'a'.repeat(999)} ${'b'.repeat(10)}`)).toBe('a'.repeat(999));
  });
});

describe('shouldAutoEnableVoice', () => {
  it.each([
    [false, false, true],
    [false, true, false],
    [true, false, false],
    [true, true, false],
  ])('voiceEnabled=%s alreadyDone=%s → %s', (voiceEnabled, alreadyDone, expected) => {
    expect(shouldAutoEnableVoice({ voiceEnabled, alreadyDone })).toBe(expected);
  });
});

describe('estimatedSpeechEnd', () => {
  it('subtracts the silence window when silence ended the turn', () => {
    expect(estimatedSpeechEnd({ stoppedAt: 10_000, endedBy: 'silence', silenceMs: 1500 })).toBe(8500);
  });

  it('uses the stop time when the learner tapped', () => {
    expect(estimatedSpeechEnd({ stoppedAt: 10_000, endedBy: 'tap', silenceMs: 1500 })).toBe(10_000);
  });
});
