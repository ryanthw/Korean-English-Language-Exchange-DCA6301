import { Link } from 'react-router';
import { useLanguage } from '../../context/LanguageContext';
import { LegalPage } from './LegalPage';

// Plain-language terms for a class project (task 074). Korean text is a developer draft for
// Dr. Kim's review.
export function Terms() {
  const { t } = useLanguage();
  return (
    <LegalPage
      title={t('Terms of Service', '이용약관')}
      intro={t(
        'LangMatch is a Korean–English language-exchange web app built as a Georgia Tech class project. By creating an account, you agree to these terms.',
        'LangMatch는 조지아공대(Georgia Tech) 수업 프로젝트로 만든 한국어–영어 언어 교환 웹 앱입니다. 계정을 만들면 이 약관에 동의하는 것으로 간주됩니다.'
      )}
      related={{ to: '/privacy', label: t('Privacy Policy', '개인정보처리방침') }}
      sections={[
        {
          heading: t('Your account', '계정'),
          body: (
            <ul>
              <li>{t('Give accurate information when you sign up.', '가입할 때 정확한 정보를 입력하세요.')}</li>
              <li>
                {t(
                  'Keep your password private. You are responsible for what happens on your account.',
                  '비밀번호를 다른 사람과 공유하지 마세요. 계정에서 일어나는 활동은 본인에게 책임이 있습니다.'
                )}
              </li>
            </ul>
          ),
        },
        {
          heading: t('Be respectful', '서로 존중하기'),
          body: (
            <>
              <ul>
                <li>
                  {t(
                    'No harassment, hate speech, sexual content, spam or scams.',
                    '괴롭힘, 혐오 표현, 성적인 콘텐츠, 스팸, 사기는 금지됩니다.'
                  )}
                </li>
                <li>
                  {t(
                    'Don’t share other people’s personal information without their permission.',
                    '다른 사람의 개인정보를 동의 없이 공유하지 마세요.'
                  )}
                </li>
                <li>
                  {t(
                    'Don’t try to break, overload or misuse LangMatch.',
                    'LangMatch를 망가뜨리거나, 과부하를 일으키거나, 악용하려 하지 마세요.'
                  )}
                </li>
              </ul>
              <p>
                {t(
                  'The LangMatch team may remove content or accounts that break these rules.',
                  'LangMatch 팀은 이 규칙을 어긴 콘텐츠나 계정을 삭제할 수 있습니다.'
                )}
              </p>
            </>
          ),
        },
        {
          heading: t('Your content', '내 콘텐츠'),
          body: (
            <p>
              {t(
                'You are responsible for what you post, such as messages, postcards, your bio and your photo. The learners you talk with can see what you send them.',
                '메시지, 엽서, 자기소개, 사진 등 내가 올린 내용은 본인에게 책임이 있습니다. 대화하는 학습자는 내가 보낸 내용을 볼 수 있습니다.'
              )}
            </p>
          ),
        },
        {
          heading: t('AI features', 'AI 기능'),
          body: (
            <p>
              {t(
                'The AI Tutor, translator and AI Assistant can make mistakes. Use them to practice, and don’t rely on them for important decisions.',
                'AI 튜터, 번역기, AI 도우미는 틀릴 수 있습니다. 연습용으로 사용하고, 중요한 결정에는 의존하지 마세요.'
              )}
            </p>
          ),
        },
        {
          heading: t('No guarantees', '보증의 부인'),
          body: (
            <p>
              {t(
                'LangMatch is provided “as is” for learning, without any guarantee that it will be available, accurate or error-free. It may change, pause or end at any time.',
                'LangMatch는 학습 목적으로 “있는 그대로” 제공되며, 항상 이용 가능하거나 정확하거나 오류가 없다는 보장은 없습니다. 서비스는 언제든지 변경, 중단 또는 종료될 수 있습니다.'
              )}
            </p>
          ),
        },
        {
          heading: t('Privacy', '개인정보'),
          body: (
            <p>
              {t('How we handle your information is described in the', '정보 처리 방식은 다음 문서에 설명되어 있습니다:')}{' '}
              <Link to="/privacy" className="text-primary hover:underline">
                {t('Privacy Policy', '개인정보처리방침')}
              </Link>
              {t('.', '.')}
            </p>
          ),
        },
      ]}
    />
  );
}
