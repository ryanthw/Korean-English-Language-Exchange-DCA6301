import { useLanguage } from '../../context/LanguageContext';
import { LegalPage } from './LegalPage';

// Every statement here must match docs/security.md and the code (task 074). Change this page
// whenever data handling changes: a new stored field, a new third-party service, new retention.
// Korean text is a developer draft for Dr. Kim's review.
export function Privacy() {
  const { t } = useLanguage();
  return (
    <LegalPage
      title={t('Privacy Policy', '개인정보처리방침')}
      intro={t(
        'LangMatch is a Korean–English language-exchange web app built as a Georgia Tech class project. This page explains, in plain language, what LangMatch stores about you, who can see it, and how to delete it.',
        'LangMatch는 조지아공대(Georgia Tech) 수업 프로젝트로 만든 한국어–영어 언어 교환 웹 앱입니다. 이 페이지는 LangMatch가 어떤 정보를 저장하는지, 누가 볼 수 있는지, 어떻게 삭제하는지 쉽게 설명합니다.'
      )}
      related={{ to: '/terms', label: t('Terms of Service', '이용약관') }}
      sections={[
        {
          heading: t('What we collect', '수집하는 정보'),
          body: (
            <ul>
              <li>
                {t(
                  'Account: your name, email address and password. The password is stored only as a secure hash, never as plain text.',
                  '계정: 이름, 이메일 주소, 비밀번호. 비밀번호는 암호화된 해시로만 저장되며 원문으로 저장되지 않습니다.'
                )}
              </li>
              <li>
                {t(
                  'Profile: your native and learning languages, level, learning goal and communication style, plus any optional details you add (age, gender, profession, MBTI, zodiac sign, time zone, bio, interests, profile photo).',
                  '프로필: 모국어와 학습 언어, 수준, 학습 목표, 소통 방식, 그리고 직접 입력한 선택 정보(나이, 성별, 직업, MBTI, 별자리, 시간대, 자기소개, 관심사, 프로필 사진).'
                )}
              </li>
              <li>
                {t(
                  'Activity: messages, postcards, scheduled meetings and availability, friends and teams, game results and badges, and AI Tutor sessions and saved vocabulary.',
                  '활동: 메시지, 엽서, 예약된 만남과 가능한 시간, 친구와 팀, 게임 결과와 배지, AI 튜터 세션과 저장한 단어.'
                )}
              </li>
            </ul>
          ),
        },
        {
          heading: t('How we use it', '정보 이용 목적'),
          body: (
            <p>
              {t(
                'We use this information to run LangMatch: to show your profile to other learners, suggest language partners, deliver messages and calls, and track your learning progress.',
                '이 정보는 LangMatch를 운영하는 데 사용됩니다. 다른 학습자에게 프로필을 보여 주고, 언어 교환 파트너를 추천하고, 메시지와 통화를 전달하고, 학습 진행 상황을 기록합니다.'
              )}
            </p>
          ),
        },
        {
          heading: t('Who can see it', '정보를 볼 수 있는 사람'),
          body: (
            <ul>
              <li>
                {t(
                  'Other learners can see your public profile (for example your name, languages, level, bio, interests and photo). If you set your profile to hidden, other learners can’t open it.',
                  '다른 학습자는 공개 프로필(예: 이름, 언어, 수준, 자기소개, 관심사, 사진)을 볼 수 있습니다. 프로필을 비공개로 설정하면 다른 학습자는 프로필을 열 수 없습니다.'
                )}
              </li>
              <li>
                {t(
                  'Private settings, such as your preferred partner gender, are visible only to you.',
                  '선호하는 파트너 성별 같은 비공개 설정은 본인만 볼 수 있습니다.'
                )}
              </li>
              <li>
                {t(
                  'Chats are visible only to the people in them.',
                  '채팅은 대화 참여자만 볼 수 있습니다.'
                )}
              </li>
            </ul>
          ),
        },
        {
          heading: t('Other services we use', '이용하는 외부 서비스'),
          body: (
            <ul>
              <li>
                {t(
                  'Google Gemini processes the text you send to the AI Tutor, the translator and the AI Assistant, including the AI Assistant’s voice recordings.',
                  'Google Gemini가 AI 튜터, 번역기, AI 도우미에 보내는 텍스트(AI 도우미의 음성 녹음 포함)를 처리합니다.'
                )}
              </li>
              <li>
                {t(
                  'The AI Tutor’s speech recognition and spoken replies use your browser’s built-in speech features. LangMatch’s server never receives your tutor audio.',
                  'AI 튜터의 음성 인식과 음성 답변은 브라우저에 내장된 음성 기능을 사용합니다. LangMatch 서버는 튜터 음성을 받지 않습니다.'
                )}
              </li>
              <li>
                {t('Agora carries video and voice calls between learners.', 'Agora가 학습자 간 영상 통화와 음성 통화를 전달합니다.')}
              </li>
              <li>
                {t(
                  'Please don’t share personal information such as your full name, phone number or address with the AI features.',
                  'AI 기능에는 실명, 전화번호, 주소 등 개인정보를 공유하지 마세요.'
                )}
              </li>
            </ul>
          ),
        },
        {
          heading: t('Cookies and browser storage', '쿠키와 브라우저 저장소'),
          body: (
            <p>
              {t(
                'A session cookie keeps you logged in. Your browser also stores a few small items, such as your display language and which chats you have already read.',
                '세션 쿠키로 로그인 상태를 유지합니다. 또한 브라우저에 표시 언어, 이미 읽은 채팅 등 간단한 정보가 저장됩니다.'
              )}
            </p>
          ),
        },
        {
          heading: t('Keeping and deleting your data', '정보 보관 및 삭제'),
          body: (
            <ul>
              <li>
                {t('Your data is stored on Georgia Tech web hosting.', '정보는 조지아공대 웹 호스팅에 저장됩니다.')}
              </li>
              <li>{t('You can delete your AI Tutor sessions at any time.', 'AI 튜터 세션은 언제든지 삭제할 수 있습니다.')}</li>
              <li>
                {t(
                  'Deleting your account (Edit Profile → Delete account) permanently removes your account, profile, friends, messages and game progress. This can’t be undone.',
                  '계정을 삭제하면(프로필 수정 → 계정 삭제) 계정, 프로필, 친구, 메시지, 게임 진행 상황이 영구적으로 삭제됩니다. 되돌릴 수 없습니다.'
                )}
              </li>
            </ul>
          ),
        },
      ]}
    />
  );
}
