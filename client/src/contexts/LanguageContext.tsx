import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { translations, type TranslationKeys } from "../locales";

interface LanguageContextType {
  currentLanguage: string;
  changeLanguage: (language: string) => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextType | null>(null);

interface LanguageProviderProps {
  children: ReactNode;
  userPreferredLanguage?: string;
}

export function LanguageProvider({ children, userPreferredLanguage }: LanguageProviderProps) {
  const [currentLanguage, setCurrentLanguage] = useState<string>("en");

  // Load language preference from user profile first, then localStorage on mount
  useEffect(() => {
    const validLanguages = ["en", "es", "zh", "tl", "vi", "ht"];
    if (userPreferredLanguage && validLanguages.includes(userPreferredLanguage)) {
      setCurrentLanguage(userPreferredLanguage);
      localStorage.setItem("preferredLanguage", userPreferredLanguage);
    } else {
      const savedLanguage = localStorage.getItem("preferredLanguage");
      if (savedLanguage && validLanguages.includes(savedLanguage)) {
        setCurrentLanguage(savedLanguage);
      }
    }
  }, [userPreferredLanguage]);

  // Update document language attribute when language changes
  useEffect(() => {
    document.documentElement.lang = currentLanguage;
  }, [currentLanguage]);

  // Save language preference to localStorage when changed
  const changeLanguage = (language: string) => {

    setCurrentLanguage(language);
    localStorage.setItem("preferredLanguage", language);
  };

  // Get translation for a key - falls back to English if translation missing
  const t = (key: string): string => {
    const translation = translations[currentLanguage as keyof typeof translations];
    if (translation) {
      return translation[key as TranslationKeys] || translations.en[key as TranslationKeys] || key;
    }
    // Fallback to English for languages without full UI translations
    return translations.en[key as TranslationKeys] || key;
  };

  return (
    <LanguageContext.Provider value={{ currentLanguage, changeLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return context;
}
