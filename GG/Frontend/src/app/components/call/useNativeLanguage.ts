import { useEffect, useState } from 'react';
import { fetchUserProfilePayload } from '@/api/profileApi';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { toStarterLanguage, type StarterLanguage } from '../../lib/conversationStarters';

/**
 * The signed-in user's native language for conversation starters (task 069). Reads the profile once
 * per user. While loading, or when `native_language` is missing or unknown, it returns the UI language.
 */
export function useNativeLanguage(): StarterLanguage {
  const { userId } = useAuth();
  const { language } = useLanguage();
  const [native, setNative] = useState<StarterLanguage | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    // fetchUserProfilePayload resolves to null on failure, so this never throws.
    void fetchUserProfilePayload(userId).then((profile) => {
      if (!cancelled) setNative(toStarterLanguage(profile?.native_language));
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return native ?? (language === 'ko' ? 'Korean' : 'English');
}
