import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  translations,
  type SupportedLanguage,
  interpolate,
  toBnNumber,
} from '../i18n/translations';

interface LanguageContextType {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  toggleLanguage: () => void;
  t: (key: string, params?: Record<string, string | number>) => string;
  formatNumber: (val: number | string) => string;
  isBangla: boolean;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LANGUAGE_STORAGE_KEY = 'agroai_language';

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<SupportedLanguage>(() => {
    try {
      const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY) as SupportedLanguage | null;
      if (saved === 'en' || saved === 'bn') {
        return saved;
      }
      return 'en';
    } catch {
      return 'en';
    }
  });

  const setLanguage = (lang: SupportedLanguage) => {
    setLanguageState(lang);
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    } catch {}
    document.documentElement.lang = lang;
  };

  const toggleLanguage = () => {
    setLanguage(language === 'en' ? 'bn' : 'en');
  };

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const t = (key: string, params?: Record<string, string | number>): string => {
    const langDict = translations[language];
    const enDict = translations.en;

    let template = langDict?.[key];
    if (template === undefined) {
      template = enDict?.[key];
    }

    if (template === undefined) {
      // Missing translation key fallback
      return key;
    }

    // Auto-convert numeric params to Bengali numerals if language is 'bn'
    if (params && language === 'bn') {
      const localizedParams: Record<string, string | number> = {};
      for (const [k, v] of Object.entries(params)) {
        if (typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v))) {
          localizedParams[k] = toBnNumber(v, 'bn');
        } else {
          localizedParams[k] = v;
        }
      }
      return interpolate(template, localizedParams);
    }

    return interpolate(template, params ?? {});
  };

  const formatNumber = (val: number | string): string => {
    const res = toBnNumber(val, language);
    return typeof res === 'string' ? res : String(res);
  };

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        toggleLanguage,
        t,
        formatNumber,
        isBangla: language === 'bn',
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = (): LanguageContextType => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};
