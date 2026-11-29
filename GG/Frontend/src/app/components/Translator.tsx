import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, ArrowRightLeft, Volume2, Loader2 } from 'lucide-react';
import { useTranslator } from '../context/TranslatorContext';
import { useLanguage } from '../context/LanguageContext';
import { friendlyLoadError } from '@/lib/loadError';

export function Translator() {
  const { isTranslatorOpen, setIsTranslatorOpen, translateText } = useTranslator();
  const { t } = useLanguage();
  const [inputText, setInputText] = useState('');
  const [outputText, setOutputText] = useState('');
  const [fromLang, setFromLang] = useState('en');
  const [toLang, setToLang] = useState('ko');
  const [translating, setTranslating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleTranslate = async () => {
    if (!inputText.trim() || translating) return;
    setTranslating(true);
    setErrorMsg(null);
    setOutputText('');
    try {
      const translated = await translateText(inputText, fromLang, toLang);
      setOutputText(translated);
    } catch (e: unknown) {
      setErrorMsg(friendlyLoadError(e, t, t("We couldn't translate that. Please try again.", '번역하지 못했어요. 다시 시도해 주세요.')));
    } finally {
      setTranslating(false);
    }
  };

  const swapLanguages = () => {
    setFromLang(toLang);
    setToLang(fromLang);
    setInputText(outputText);
    setOutputText(inputText);
    setErrorMsg(null);
  };

  return (
    <AnimatePresence>
      {isTranslatorOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-overlay z-50 flex items-center justify-center p-4"
          onClick={() => setIsTranslatorOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: 'spring', damping: 26, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-card rounded-2xl w-full max-w-2xl max-h-[calc(100dvh-2rem)] flex flex-col shadow-2xl overflow-hidden"
          >
            <div className="flex shrink-0 items-center justify-between p-6 border-b border-border">
              <h3 className="text-lg font-semibold text-foreground">
                {t('Translator', '번역기')}
              </h3>
              <button
                type="button"
                onClick={() => setIsTranslatorOpen(false)}
                className="p-2 rounded-lg hover:bg-muted transition-colors"
                aria-label={t('Close', '닫기')}
              >
                <X className="w-5 h-5 text-muted-foreground" />
              </button>
            </div>

            <div className="min-h-0 overflow-y-auto p-6 space-y-4">
              <div className="flex items-center gap-3 sm:gap-4">
                <select
                  value={fromLang}
                  onChange={(e) => setFromLang(e.target.value)}
                  className="flex-1 min-w-0 px-3 sm:px-4 py-3 rounded-xl border border-border focus:outline-none focus:ring-2 focus:ring-accent-blue text-sm"
                >
                  <option value="en">English</option>
                  <option value="ko">한국어 Korean</option>
                </select>

                <button
                  type="button"
                  onClick={swapLanguages}
                  className="p-3 rounded-xl border border-border hover:bg-muted/50 transition-colors shrink-0"
                  aria-label={t('Swap languages', '언어 바꾸기')}
                >
                  <ArrowRightLeft className="w-5 h-5 text-muted-foreground" />
                </button>

                <select
                  value={toLang}
                  onChange={(e) => setToLang(e.target.value)}
                  className="flex-1 min-w-0 px-3 sm:px-4 py-3 rounded-xl border border-border focus:outline-none focus:ring-2 focus:ring-accent-blue text-sm"
                >
                  <option value="ko">한국어 Korean</option>
                  <option value="en">English</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium text-foreground">
                      {fromLang === 'en' ? 'English' : '한국어'}
                    </span>
                    <button type="button" className="p-1 hover:bg-muted rounded transition-colors">
                      <Volume2 className="w-4 h-4 text-muted-foreground" />
                    </button>
                  </div>
                  <textarea
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder={t('Enter text to translate...', '번역할 텍스트 입력...')}
                    className="w-full h-36 sm:h-40 px-4 py-3 rounded-xl border border-border focus:outline-none focus:ring-2 focus:ring-accent-blue resize-none text-sm"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium text-foreground">
                      {toLang === 'ko' ? '한국어' : 'English'}
                    </span>
                    <button type="button" className="p-1 hover:bg-muted rounded transition-colors">
                      <Volume2 className="w-4 h-4 text-muted-foreground" />
                    </button>
                  </div>
                  <div className="w-full h-36 sm:h-40 px-4 py-3 rounded-xl border border-border bg-muted/30 overflow-y-auto text-sm">
                    {translating ? (
                      <span className="inline-flex items-center gap-2 text-muted-foreground">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {t('Translating…', '번역 중…')}
                      </span>
                    ) : errorMsg ? (
                      <span className="flex flex-col items-start gap-2 text-destructive" role="alert">
                        <span>{errorMsg}</span>
                        <button
                          type="button"
                          onClick={() => void handleTranslate()}
                          className="text-xs font-medium underline"
                        >
                          {t('Try again', '다시 시도')}
                        </button>
                      </span>
                    ) : outputText ? (
                      outputText
                    ) : (
                      <span className="text-muted-foreground">
                        {t('Translation will appear here', '번역이 여기에 표시됩니다')}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleTranslate()}
                disabled={!inputText.trim() || translating}
                className="w-full bg-muted-foreground text-background py-3.5 rounded-xl font-medium hover:bg-muted-foreground/90 disabled:bg-muted-foreground/50 disabled:text-background/80 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-2"
              >
                {translating && <Loader2 className="w-4 h-4 animate-spin" />}
                {translating ? t('Translating…', '번역 중…') : t('Translate', '번역하기')}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
