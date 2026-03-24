/**
 * Google Cloud Translation API Wrapper
 * 
 * Provides automatic translation between English and Spanish for notification templates.
 * Includes graceful degradation when API key is missing or quota is exceeded.
 */

// Supported language codes for translation
export type SupportedLanguage = 'en' | 'es' | 'zh' | 'tl' | 'vi' | 'ht';
export const SUPPORTED_LANGUAGES: { code: SupportedLanguage; name: string; flag: string }[] = [
  { code: 'en', name: 'English', flag: '🇺🇸' },
  { code: 'es', name: 'Spanish', flag: '🇪🇸' },
  { code: 'zh', name: 'Chinese', flag: '🇨🇳' },
  { code: 'tl', name: 'Tagalog', flag: '🇵🇭' },
  { code: 'vi', name: 'Vietnamese', flag: '🇻🇳' },
  { code: 'ht', name: 'Haitian Creole', flag: '🇭🇹' },
];

interface TranslateOptions {
  text: string;
  sourceLanguage: string;
  targetLanguage: string;
}

interface TranslateResult {
  success: boolean;
  translatedText?: string;
  error?: string;
  usedFallback?: boolean;
}

/**
 * Preserve Handlebars variables during translation
 * Replaces {{variableName}} with numbered placeholders before translation
 * and restores them after translation
 */
function preserveHandlebarsVariables(text: string): { processedText: string; variables: string[] } {
  const variables: string[] = [];
  // Match Handlebars variables like {{variableName}} or {{{variableName}}}
  const processedText = text.replace(/\{\{\{?[^}]+\}\}\}?/g, (match) => {
    const index = variables.length;
    variables.push(match);
    // Use a placeholder that won't be translated (XML-like tag)
    return `<var${index}/>`;
  });
  return { processedText, variables };
}

function restoreHandlebarsVariables(text: string, variables: string[]): string {
  let result = text;
  variables.forEach((variable, index) => {
    // Handle various ways the API might return the placeholder
    const patterns = [
      `<var${index}/>`,
      `<var${index} />`,
      `&lt;var${index}/&gt;`,
      `&lt;var${index} /&gt;`,
    ];
    for (const pattern of patterns) {
      result = result.replace(new RegExp(pattern, 'gi'), variable);
    }
  });
  return result;
}

/**
 * Translate text using Google Cloud Translation API
 * Falls back to original text if API is unavailable or fails
 * Preserves Handlebars template variables ({{...}}) during translation
 */
export async function translateText(options: TranslateOptions): Promise<TranslateResult> {
  const { text, sourceLanguage, targetLanguage } = options;
  
  // No translation needed if source and target are the same
  if (sourceLanguage === targetLanguage) {
    return {
      success: true,
      translatedText: text
    };
  }
  
  // Check if API key is configured
  const apiKey = process.env.GOOGLE_TRANSLATION_API_KEY;
  if (!apiKey) {
    console.warn('⚠️  Google Translation API key not configured. Auto-translation disabled.');
    return {
      success: false,
      error: 'Translation API key not configured',
      usedFallback: true,
      translatedText: text // Fallback to original text
    };
  }
  
  try {
    // Preserve Handlebars variables before translation
    const { processedText, variables } = preserveHandlebarsVariables(text);
    
    // Call Google Cloud Translation API v2 (simpler, REST-based)
    const url = new URL('https://translation.googleapis.com/language/translate/v2');
    url.searchParams.set('key', apiKey);
    url.searchParams.set('q', processedText);
    url.searchParams.set('source', sourceLanguage);
    url.searchParams.set('target', targetLanguage);
    url.searchParams.set('format', 'html'); // Preserve HTML tags
    
    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'Accept': 'application/json'
      }
    });
    
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      const errorMessage = errorData.error?.message || `HTTP ${response.status}: ${response.statusText}`;
      
      console.error(`❌ Google Translation API error: ${errorMessage}`);
      
      return {
        success: false,
        error: errorMessage,
        usedFallback: true,
        translatedText: text // Fallback to original text
      };
    }
    
    const data = await response.json();
    let translatedText = data.data?.translations?.[0]?.translatedText;
    
    if (!translatedText) {
      console.error('❌ Translation API returned empty result');
      return {
        success: false,
        error: 'Translation API returned empty result',
        usedFallback: true,
        translatedText: text
      };
    }
    
    // Restore Handlebars variables after translation
    translatedText = restoreHandlebarsVariables(translatedText, variables);
    
    return {
      success: true,
      translatedText
    };
    
  } catch (error: any) {
    console.error(`❌ Translation API request failed: ${error.message}`);
    
    return {
      success: false,
      error: error.message,
      usedFallback: true,
      translatedText: text // Fallback to original text
    };
  }
}

/**
 * Batch translate multiple texts
 * More efficient for translating multiple fields at once
 * Preserves Handlebars template variables ({{...}}) during translation
 */
export async function translateBatch(
  texts: string[],
  sourceLanguage: string,
  targetLanguage: string
): Promise<TranslateResult[]> {
  // No translation needed if source and target are the same
  if (sourceLanguage === targetLanguage) {
    return texts.map(text => ({
      success: true,
      translatedText: text
    }));
  }
  
  // Check if API key is configured
  const apiKey = process.env.GOOGLE_TRANSLATION_API_KEY;
  if (!apiKey) {
    console.warn('⚠️  Google Translation API key not configured. Auto-translation disabled.');
    return texts.map(text => ({
      success: false,
      error: 'Translation API key not configured',
      usedFallback: true,
      translatedText: text
    }));
  }
  
  try {
    // Preserve Handlebars variables before translation
    const preserved = texts.map(text => preserveHandlebarsVariables(text));
    const processedTexts = preserved.map(p => p.processedText);
    
    // Call Google Cloud Translation API v2 with multiple texts
    const url = `https://translation.googleapis.com/language/translate/v2?key=${apiKey}`;
    
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({
        q: processedTexts,
        source: sourceLanguage,
        target: targetLanguage,
        format: 'html'
      })
    });
    
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      const errorMessage = errorData.error?.message || `HTTP ${response.status}: ${response.statusText}`;
      
      console.error(`❌ Google Translation API batch error: ${errorMessage}`);
      
      // Return fallback for all texts
      return texts.map(text => ({
        success: false,
        error: errorMessage,
        usedFallback: true,
        translatedText: text
      }));
    }
    
    const data = await response.json();
    const translations = data.data?.translations || [];
    
    // Map results back to input array and restore variables
    return texts.map((text, index) => {
      let translatedText = translations[index]?.translatedText;
      
      if (!translatedText) {
        return {
          success: false,
          error: 'Translation API returned empty result',
          usedFallback: true,
          translatedText: text
        };
      }
      
      // Restore Handlebars variables
      translatedText = restoreHandlebarsVariables(translatedText, preserved[index].variables);
      
      return {
        success: true,
        translatedText
      };
    });
    
  } catch (error: any) {
    console.error(`❌ Translation API batch request failed: ${error.message}`);
    
    // Return fallback for all texts
    return texts.map(text => ({
      success: false,
      error: error.message,
      usedFallback: true,
      translatedText: text
    }));
  }
}

/**
 * Translate an email template from one language to another
 * Preserves formatting and handles all fields
 */
export interface EmailTemplateTranslation {
  subject: string;
  bodyHtml: string;
  bodyText: string;
}

export async function translateEmailTemplate(
  template: { subject: string; bodyHtml: string; bodyText: string },
  sourceLanguage: string,
  targetLanguage: string
): Promise<TranslateResult & { template?: EmailTemplateTranslation }> {
  const results = await translateBatch(
    [template.subject, template.bodyHtml, template.bodyText],
    sourceLanguage,
    targetLanguage
  );
  
  const allSucceeded = results.every(r => r.success);
  const anyFallback = results.some(r => r.usedFallback);
  
  return {
    success: allSucceeded,
    usedFallback: anyFallback,
    error: allSucceeded ? undefined : 'Some translations failed',
    template: {
      subject: results[0].translatedText || template.subject,
      bodyHtml: results[1].translatedText || template.bodyHtml,
      bodyText: results[2].translatedText || template.bodyText
    }
  };
}

/**
 * Translate an SMS template from one language to another
 */
export interface SmsTemplateTranslation {
  bodyTextShort: string;
  bodyTextLong: string;
}

export async function translateSmsTemplate(
  template: { bodyTextShort: string; bodyTextLong: string },
  sourceLanguage: string,
  targetLanguage: string
): Promise<TranslateResult & { template?: SmsTemplateTranslation }> {
  const results = await translateBatch(
    [template.bodyTextShort, template.bodyTextLong],
    sourceLanguage,
    targetLanguage
  );
  
  const allSucceeded = results.every(r => r.success);
  const anyFallback = results.some(r => r.usedFallback);
  
  return {
    success: allSucceeded,
    usedFallback: anyFallback,
    error: allSucceeded ? undefined : 'Some translations failed',
    template: {
      bodyTextShort: results[0].translatedText || template.bodyTextShort,
      bodyTextLong: results[1].translatedText || template.bodyTextLong
    }
  };
}

/**
 * Check if Google Translation API is configured and available
 */
export async function isTranslationAvailable(): Promise<boolean> {
  const apiKey = process.env.GOOGLE_TRANSLATION_API_KEY;
  if (!apiKey) {
    return false;
  }
  
  try {
    // Simple test translation to verify API key works
    const result = await translateText({
      text: 'test',
      sourceLanguage: 'en',
      targetLanguage: 'es'
    });
    
    return result.success;
  } catch {
    return false;
  }
}
