// Copy for the tutor's voice controls (task 037 plan D7): [English, Korean] pairs passed to
// t(...pair). Drafts: revise with D6KELE-9's error table; the Korean goes to Dr. Kim's review
// (D6KELE-64). The mic notice is security.md → Notices → "Before first microphone use".
import type { VoiceMessageKey } from './voiceState';

type Copy = readonly [en: string, ko: string];

export const VOICE_MESSAGES: Record<VoiceMessageKey, Copy> = {
  didntCatch: ["Didn't catch that, try again.", '잘 듣지 못했어요. 다시 말해 주세요.'],
  micError: ["Couldn't start listening. Try again.", '듣기를 시작하지 못했어요. 다시 시도해 주세요.'],
  networkRetry: ['Speech recognition had a connection problem. Try again.', '음성 인식 연결에 문제가 있었어요. 다시 시도해 주세요.'],
  saveFailed: ["Couldn't save the speaker setting. Try again.", '스피커 설정을 저장하지 못했어요. 다시 시도해 주세요.'],
  unsupported: [
    "Voice input isn't supported in this browser. Try Chrome, Edge or Safari. You can still type.",
    '이 브라우저에서는 음성 입력을 지원하지 않아요. Chrome, Edge 또는 Safari를 사용해 보세요. 입력은 계속 할 수 있어요.',
  ],
  'no-language': [
    'Set the language you are learning in your profile to use voice.',
    '음성을 사용하려면 프로필에서 학습 언어를 설정하세요.',
  ],
  'permission-denied': [
    "Microphone access is blocked. Allow it in your browser's site settings, then reload the page.",
    '마이크 사용이 차단되어 있어요. 브라우저의 사이트 설정에서 허용한 후 페이지를 새로고침하세요.',
  ],
  'audio-capture': ['No microphone was found. Check that one is connected.', '마이크를 찾을 수 없어요. 마이크가 연결되어 있는지 확인하세요.'],
  network: [
    "Voice input isn't available in this browser right now. You can still type.",
    '지금 이 브라우저에서는 음성 입력을 사용할 수 없어요. 입력은 계속 할 수 있어요.',
  ],
};

export const VOICE_LABELS = {
  listening: ['Listening…', '듣고 있어요…'],
  sending: ['Sending…', '보내는 중…'],
  micStart: ['Start speaking', '말하기 시작'],
  micStop: ['Stop and send', '멈추고 보내기'],
  speakerMute: ['Mute spoken replies', '음성 답변 끄기'],
  speakerUnmute: ['Turn on spoken replies', '음성 답변 켜기'],
  noVoice: ["Spoken replies aren't available for this language in this browser.", '이 브라우저에서는 이 언어로 답변을 들을 수 없어요.'],
  replay: ['Replay', '다시 듣기'],
  stop: ['Stop', '정지'],
  noticeTitle: ['Before you use the microphone', '마이크를 사용하기 전에'],
  noticeBody: [
    "Your browser converts your speech to text. In some browsers (such as Chrome), this happens on the browser company's servers. LangMatch never receives or stores your audio.",
    '음성은 브라우저가 텍스트로 변환합니다. 일부 브라우저(예: Chrome)에서는 이 변환이 브라우저 회사의 서버에서 이루어집니다. LangMatch는 사용자의 음성을 받거나 저장하지 않습니다.',
  ],
  noticeContinue: ['Continue', '계속'],
  noticeCancel: ['Cancel', '취소'],
} as const satisfies Record<string, Copy>;
