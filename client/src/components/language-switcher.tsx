import { useLanguage } from "@/contexts/LanguageContext";

const LANGUAGES = [
  { code: 'en', name: 'English', flag: '🇺🇸' },
  { code: 'es', name: 'Español', flag: '🇪🇸' },
  { code: 'zh', name: '中文', flag: '🇨🇳' },
  { code: 'tl', name: 'Tagalog', flag: '🇵🇭' },
  { code: 'vi', name: 'Tiếng Việt', flag: '🇻🇳' },
  { code: 'ht', name: 'Kreyòl Ayisyen', flag: '🇭🇹' },
];

export function LanguageSwitcher() {
  const { currentLanguage, changeLanguage } = useLanguage();
  const currentLang = LANGUAGES.find(l => l.code === currentLanguage) || LANGUAGES[0];
  
  return (
    <div className="flex items-center space-x-2">
      <span className="text-lg" aria-hidden="true">{currentLang.flag}</span>
      <select 
        value={currentLanguage} 
        onChange={(e) => changeLanguage(e.target.value)}
        aria-label="Language"
        className="w-32 h-8 text-sm rounded-md border border-input bg-background px-2 py-1 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        data-testid="select-language"
      >
        {LANGUAGES.map(lang => (
          <option key={lang.code} value={lang.code}>
            {lang.name}
          </option>
        ))}
      </select>
    </div>
  );
}
