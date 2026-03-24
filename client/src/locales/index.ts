export { en, type TranslationKeys } from './en';
export { es } from './es';
export { zh } from './zh';
export { tl } from './tl';
export { vi } from './vi';
export { ht } from './ht';

import { en } from './en';
import { es } from './es';
import { zh } from './zh';
import { tl } from './tl';
import { vi } from './vi';
import { ht } from './ht';

export const translations = {
  en,
  es,
  zh,
  tl,
  vi,
  ht
};

export type SupportedLanguage = keyof typeof translations;
