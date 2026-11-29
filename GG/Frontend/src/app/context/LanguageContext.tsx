import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { fetchUserProfilePayload } from '@/api/profileApi';

type Language = 'en' | 'ko';

interface LanguageContextType {
  language: Language;
  t: (en: string, ko: string) => string;
  /** Call after a profile save succeeds. 'Korean' → ko, anything else → en. */
  applyNativeLanguage: (nativeLanguage: string | null | undefined) => void;
  /** Dev builds only: force a UI language over the profile (null clears it). No-op in production. */
  setDevLanguageOverride: (lang: Language | null) => void;
}

// Cache of the language derived from the profile, so the first paint after a reload matches.
// The profile always wins once it loads (task 073, D3).
const LANGUAGE_CACHE_KEY = 'lm_lang';
// Dev-only override for checking both languages (task 073, D4). Ignored in production builds.
const DEV_OVERRIDE_KEY = 'lm_lang_dev';

/** The UI language follows the user's native language (task 073). */
export function languageFromNative(native?: string | null): Language {
  return native === 'Korean' ? 'ko' : 'en';
}

function isLanguage(value: unknown): value is Language {
  return value === 'en' || value === 'ko';
}

/** Before login or before a profile exists (task 073, D1). */
function browserLanguage(): Language {
  try {
    return navigator.language.toLowerCase().startsWith('ko') ? 'ko' : 'en';
  } catch {
    return 'en';
  }
}

function readStorage(key: string): Language | null {
  try {
    const saved = localStorage.getItem(key);
    return isLanguage(saved) ? saved : null;
  } catch {
    // storage blocked (private window, site data disabled)
    return null;
  }
}

function writeStorage(key: string, value: Language | null) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // not persisted; the value still applies until the next page load
  }
}

function readDevOverride(): Language | null {
  return import.meta.env.DEV ? readStorage(DEV_OVERRIDE_KEY) : null;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const { userId, status } = useAuth();
  // A new tab starts with no userId while /me is still loading; that isn't a logout,
  // so keep the cached language until auth settles.
  const loggedOut = !userId && status !== 'loading';
  const [derived, setDerived] = useState<Language>(() => readStorage(LANGUAGE_CACHE_KEY) ?? browserLanguage());
  const [devOverride, setDevOverride] = useState<Language | null>(readDevOverride);

  const applyDerived = useCallback((lang: Language) => {
    setDerived(lang);
    writeStorage(LANGUAGE_CACHE_KEY, lang);
  }, []);

  useEffect(() => {
    if (!userId) {
      if (!loggedOut) return;
      // Logged out: forget the previous user's language and fall back to the browser locale.
      writeStorage(LANGUAGE_CACHE_KEY, null);
      setDerived(browserLanguage());
      return;
    }
    let cancelled = false;
    void fetchUserProfilePayload(userId).then((profile) => {
      // No profile yet, or the request failed: keep the cached / locale value.
      if (cancelled || !profile?.native_language) return;
      applyDerived(languageFromNative(profile.native_language));
    });
    return () => {
      cancelled = true;
    };
  }, [userId, loggedOut, applyDerived]);

  const applyNativeLanguage = useCallback(
    (nativeLanguage: string | null | undefined) => {
      if (nativeLanguage) applyDerived(languageFromNative(nativeLanguage));
    },
    [applyDerived]
  );

  const setDevLanguageOverride = useCallback((lang: Language | null) => {
    if (!import.meta.env.DEV) return;
    setDevOverride(lang);
    writeStorage(DEV_OVERRIDE_KEY, lang);
  }, []);

  const language = devOverride ?? derived;

  const t = (en: string, ko: string) => {
    return language === 'ko' ? ko : en;
  };

  return (
    <LanguageContext.Provider value={{ language, t, applyNativeLanguage, setDevLanguageOverride }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within LanguageProvider');
  }
  return context;
}
