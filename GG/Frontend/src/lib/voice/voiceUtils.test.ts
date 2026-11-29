// Unit tests for the Voice I/O module's pure helpers (task 075, D6KELE-81).
import { describe, expect, it } from 'vitest';
import {
  joinTranscript,
  mapRecognitionError,
  pickVoice,
  speechDuration,
  speechLangFor,
  splitSentences,
  VoiceError,
  type VoiceLike,
} from './voiceUtils';

const voice = (name: string, lang: string, localService = true, isDefault = false): VoiceLike => ({
  name,
  lang,
  localService,
  default: isDefault,
});

describe('speechLangFor', () => {
  it.each(['Korean', 'korean', 'ko', 'ko-KR', '한국어', '  Korean  '])('maps %j to ko-KR', (value) => {
    expect(speechLangFor(value)).toBe('ko-KR');
  });

  it.each(['English', 'ENGLISH', 'en', 'en-US', '영어'])('maps %j to en-US', (value) => {
    expect(speechLangFor(value)).toBe('en-US');
  });

  it.each(['', '   ', 'Japanese', 'en-GB', null, undefined])('returns null for %j', (value) => {
    expect(speechLangFor(value)).toBeNull();
  });
});

describe('mapRecognitionError', () => {
  it.each([
    ['not-allowed', 'permission-denied'],
    ['service-not-allowed', 'permission-denied'],
    ['no-speech', 'no-speech'],
    ['audio-capture', 'audio-capture'],
    ['aborted', 'aborted'],
    ['language-not-supported', 'unsupported'],
    ['network', 'network'],
    ['bad-grammar', 'network'],
    ['', 'network'],
  ])('maps %j to %j', (error, expected) => {
    expect(mapRecognitionError(error)).toBe(expected);
  });
});

describe('VoiceError', () => {
  it('keeps the code and uses it as the default message', () => {
    const err = new VoiceError('no-speech');
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('VoiceError');
    expect(err.code).toBe('no-speech');
    expect(err.message).toBe('no-speech');
    expect(new VoiceError('network', 'offline').message).toBe('offline');
  });
});

describe('joinTranscript', () => {
  it('joins final and interim text with single spaces', () => {
    expect(joinTranscript('Hello', 'wor')).toBe('Hello wor');
    expect(joinTranscript('a  b', '')).toBe('a b');
    expect(joinTranscript('', '  hi  ')).toBe('hi');
    expect(joinTranscript('', '')).toBe('');
  });
});

describe('splitSentences', () => {
  it('splits English sentences at sentence punctuation', () => {
    expect(splitSentences('Hello there, how are you today? I am fine, thank you very much.')).toEqual([
      'Hello there, how are you today?',
      'I am fine, thank you very much.',
    ]);
  });

  it('splits Korean sentences', () => {
    expect(
      splitSentences('오늘은 한국어로 자기소개를 연습해 볼까요? 먼저 당신의 이름과 좋아하는 취미를 말해 주세요.')
    ).toEqual(['오늘은 한국어로 자기소개를 연습해 볼까요?', '먼저 당신의 이름과 좋아하는 취미를 말해 주세요.']);
  });

  it('joins short sentences with the next one, and a short last piece with the one before', () => {
    expect(splitSentences('안녕하세요. 만나서 반가워요. 오늘 날씨가 정말 좋네요?')).toEqual([
      '안녕하세요. 만나서 반가워요. 오늘 날씨가 정말 좋네요?',
    ]);
    expect(splitSentences('Hi. Ok. Yes.')).toEqual(['Hi. Ok. Yes.']);
  });

  it('keeps decimals whole', () => {
    expect(splitSentences('The price is 3.5 dollars today, which is cheap. Do you want to buy one now?')).toEqual([
      'The price is 3.5 dollars today, which is cheap.',
      'Do you want to buy one now?',
    ]);
  });

  it('keeps closing quotes and brackets with their sentence', () => {
    expect(splitSentences('She said "I love Korean food." Then she ordered some bibimbap.')).toEqual([
      'She said "I love Korean food."',
      'Then she ordered some bibimbap.',
    ]);
    expect(splitSentences('That is a great answer (really!) and I mean it. Keep practicing every single day.')).toEqual([
      'That is a great answer (really!)',
      'and I mean it. Keep practicing every single day.',
    ]);
  });

  it('keeps repeated terminators together', () => {
    expect(splitSentences('Really?! That is so surprising to hear. Wait... are you sure about that?')).toEqual([
      'Really?! That is so surprising to hear.',
      'Wait... are you sure about that?',
    ]);
  });

  it('splits at line breaks', () => {
    expect(splitSentences('First line without punctuation\nSecond line also without it')).toEqual([
      'First line without punctuation',
      'Second line also without it',
    ]);
    expect(splitSentences('First line without punctuation\r\nSecond line also without it')).toEqual([
      'First line without punctuation',
      'Second line also without it',
    ]);
  });

  it('returns text without punctuation as one piece, with whitespace collapsed', () => {
    expect(splitSentences('hello how  are you   doing today my friend')).toEqual(['hello how are you doing today my friend']);
  });

  it('returns nothing for empty input', () => {
    expect(splitSentences('')).toEqual([]);
    expect(splitSentences('   \n  ')).toEqual([]);
    expect(splitSentences(null as unknown as string)).toEqual([]);
  });

  it('honors a custom minLength', () => {
    expect(splitSentences('Hi. Ok. Yes.', { minLength: 1 })).toEqual(['Hi.', 'Ok.', 'Yes.']);
  });

  describe('long pieces', () => {
    it('cuts at the last comma before maxLength', () => {
      expect(splitSentences('alpha beta gamma, delta epsilon zeta eta theta', { maxLength: 30, minLength: 1 })).toEqual([
        'alpha beta gamma,',
        'delta epsilon zeta eta theta',
      ]);
    });

    it('cuts at the last space when there is no usable comma', () => {
      expect(splitSentences('one two three four five six seven eight nine', { maxLength: 20, minLength: 1 })).toEqual([
        'one two three four',
        'five six seven',
        'eight nine',
      ]);
    });

    it('hard-cuts text with no comma or space', () => {
      expect(splitSentences('x'.repeat(50), { maxLength: 20, minLength: 1 })).toEqual(['x'.repeat(20), 'x'.repeat(20), 'x'.repeat(10)]);
    });

    it('keeps every piece within the default 200 characters without losing text', () => {
      const long = Array.from({ length: 90 }, (_, i) => `w${i}`).join(', ');
      expect(Array.from(long).length).toBeGreaterThan(200);
      const pieces = splitSentences(long);
      expect(pieces.length).toBeGreaterThan(1);
      for (const piece of pieces) expect(Array.from(piece).length).toBeLessThanOrEqual(200);
      expect(pieces.join(' ')).toBe(long);
    });

    it('counts Korean characters, not bytes', () => {
      const pieces = splitSentences('가'.repeat(250));
      expect(pieces.map((p) => Array.from(p).length)).toEqual([200, 50]);
    });
  });
});

describe('pickVoice', () => {
  it('Windows Chrome: prefers the Google voice over the local Microsoft one', () => {
    const voices = [
      voice('Microsoft Heami - Korean (Korean)', 'ko-KR'),
      voice('Google 한국의', 'ko-KR', false),
      voice('Microsoft David - English (United States)', 'en-US', true, true),
    ];
    expect(pickVoice(voices, 'ko-KR')?.name).toBe('Google 한국의');
    expect(pickVoice(voices, 'en-US')?.name).toBe('Microsoft David - English (United States)');
  });

  it('Edge: prefers an Online (Natural) voice over a local one', () => {
    const voices = [
      voice('Microsoft Heami - Korean (Korean)', 'ko-KR'),
      voice('Microsoft SunHi Online (Natural) - Korean (Korean)', 'ko-KR', false),
    ];
    expect(pickVoice(voices, 'ko-KR')?.name).toBe('Microsoft SunHi Online (Natural) - Korean (Korean)');
  });

  it('Mac Safari: prefers the Premium voice', () => {
    const voices = [voice('Yuna', 'ko-KR'), voice('Yuna (Premium)', 'ko-KR'), voice('Samantha', 'en-US', true, true)];
    expect(pickVoice(voices, 'ko-KR')?.name).toBe('Yuna (Premium)');
    expect(pickVoice(voices, 'en-US')?.name).toBe('Samantha');
  });

  it('iOS: picks the exact-language local voice', () => {
    const voices = [voice('Yuna', 'ko-KR'), voice('Daniel', 'en-GB'), voice('Samantha', 'en-US', true, true)];
    expect(pickVoice(voices, 'en-US')?.name).toBe('Samantha');
    expect(pickVoice(voices, 'ko-KR')?.name).toBe('Yuna');
  });

  it('prefers an exact language match over a better-sounding voice with the same prefix', () => {
    const voices = [voice('Google UK English Female', 'en-GB', false), voice('Alex', 'en-US')];
    expect(pickVoice(voices, 'en-US')?.name).toBe('Alex');
  });

  it('falls back to the language prefix, then the browser default', () => {
    const voices = [voice('Daniel', 'en-GB'), voice('Karen', 'en-AU', true, true)];
    expect(pickVoice(voices, 'en-US')?.name).toBe('Karen');
  });

  it('accepts underscore language tags (Android style)', () => {
    expect(pickVoice([voice('Korean', 'ko_KR')], 'ko-KR')?.name).toBe('Korean');
  });

  it('keeps the first voice on a tie', () => {
    expect(pickVoice([voice('First', 'ko-KR'), voice('Second', 'ko-KR')], 'ko-KR')?.name).toBe('First');
  });

  it('returns null when no voice speaks the language', () => {
    expect(pickVoice([voice('Kyoko', 'ja-JP')], 'ko-KR')).toBeNull();
    expect(pickVoice([], 'en-US')).toBeNull();
  });
});

describe('speechDuration', () => {
  it('measures from the start of speech to the last recognized words', () => {
    expect(
      speechDuration({ speechStartAt: 1000, firstResultAt: 1200, lastResultAt: 3000, speechEndAt: 3500, stoppedAt: 5000 })
    ).toBe(2000);
  });

  it('falls back to the first result for the start', () => {
    expect(speechDuration({ firstResultAt: 1200, lastResultAt: 3000 })).toBe(1800);
  });

  it('falls back to speech end, then the stop time, for the end', () => {
    expect(speechDuration({ speechStartAt: 1000, speechEndAt: 3500, stoppedAt: 5000 })).toBe(2500);
    expect(speechDuration({ speechStartAt: 1000, stoppedAt: 5000 })).toBe(4000);
  });

  it('treats a 0 timestamp as a real value', () => {
    expect(speechDuration({ speechStartAt: 0, lastResultAt: 500 })).toBe(500);
  });

  it('returns 0 when the start or end is missing, or the end is before the start', () => {
    expect(speechDuration({ lastResultAt: 3000 })).toBe(0);
    expect(speechDuration({ speechStartAt: 1000 })).toBe(0);
    expect(speechDuration({})).toBe(0);
    expect(speechDuration({ speechStartAt: 3000, lastResultAt: 1000 })).toBe(0);
  });

  it('rounds to whole milliseconds', () => {
    expect(speechDuration({ speechStartAt: 100, lastResultAt: 1333.7 })).toBe(1234);
  });
});
