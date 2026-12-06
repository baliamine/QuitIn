'use client';

import { createContext, useContext, useEffect, useMemo } from 'react';
import { en, type Dictionary } from '@/lib/i18n/dictionary';

type LocaleContextValue = {
  t: Dictionary;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    document.documentElement.lang = 'en';
    try {
      localStorage.removeItem('quitin-locale');
    } catch {
      // A saved language choice cannot be cleared in this browser.
    }
  }, []);

  const value = useMemo(() => ({ t: en }), []);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const value = useContext(LocaleContext);
  if (!value) throw new Error('useLocale must be used within LocaleProvider');
  return value;
}
