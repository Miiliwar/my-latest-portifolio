import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import en from './translations/en.js';
import am from './translations/am.js';
import om from './translations/om.js';
import ar from './translations/ar.js';

const dictionaries = { en, am, om, ar };
const LanguageContext = createContext(null);

function getInitialLanguage() {
  if (typeof window === 'undefined') return 'en';
  const saved = window.localStorage.getItem('million-language');
  return Object.hasOwn(dictionaries, saved) ? saved : 'en';
}

export function LanguageProvider({ children }) {
  const [language, setLanguage] = useState(getInitialLanguage);

  useEffect(() => {
    const rtl = language === 'ar';
    document.documentElement.lang = language;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
    document.documentElement.dataset.language = language;
    window.localStorage.setItem('million-language', language);
  }, [language]);

  const value = useMemo(() => ({ language, setLanguage, t: dictionaries[language] }), [language]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLanguage must be used inside LanguageProvider');
  return context;
}

export const languageOptions = [
  { code: 'en', name: 'English', native: 'English' },
  { code: 'am', name: 'Amharic', native: 'አማርኛ' },
  { code: 'om', name: 'Afaan Oromo', native: 'Afaan Oromoo' },
  { code: 'ar', name: 'Arabic', native: 'العربية' },
];
