import OpenAI from "openai";

const TARGET_LANGUAGES: Record<string, string> = {
  es: "Spanish",
  zh: "Mandarin Chinese",
  vi: "Vietnamese",
};

function normalizeLanguageCode(lang: string): string {
  if (!lang) return "en";
  const base = lang.split("-")[0].split("_")[0].toLowerCase();
  return base;
}

let openaiClient: OpenAI | null = null;

function getClient(): OpenAI | null {
  if (!openaiClient) {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      console.error("📞 Voice translate: OPENAI_API_KEY not set");
      return null;
    }
    openaiClient = new OpenAI({ apiKey });
  }
  return openaiClient;
}

const translationCache = new Map<string, string>();
const CACHE_MAX_SIZE = 500;

function getCacheKey(text: string, lang: string): string {
  return `${lang}:${text}`;
}

const TRANSLATE_TIMEOUT_MS = 5000;

export async function translateMessageText(text: string, targetLang: string): Promise<string> {
  const normalizedLang = normalizeLanguageCode(targetLang);

  if (!text || normalizedLang === "en") {
    return text;
  }

  const targetName = TARGET_LANGUAGES[normalizedLang];
  if (!targetName) {
    console.warn(`📞 Voice translate: unsupported language code "${targetLang}" (normalized: "${normalizedLang}"), reading original text`);
    return text;
  }

  const cacheKey = getCacheKey(text, normalizedLang);
  const cached = translationCache.get(cacheKey);
  if (cached) {
    console.log(`📞 Voice translate: cache hit for ${normalizedLang} (${text.length} chars)`);
    return cached;
  }

  const client = getClient();
  if (!client) {
    return text;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TRANSLATE_TIMEOUT_MS);

    const response = await client.chat.completions.create(
      {
        model: "gpt-4o-mini",
        temperature: 0.3,
        max_tokens: 500,
        messages: [
          {
            role: "system",
            content: `You are a translator. Translate the following message from English to ${targetName}. This is a message from a Medicaid case manager to an enrollee. Keep it natural and conversational. Return ONLY the translated text, nothing else.`,
          },
          {
            role: "user",
            content: text,
          },
        ],
      },
      { signal: controller.signal }
    );

    clearTimeout(timeout);

    const translated = response.choices[0]?.message?.content?.trim();
    if (translated) {
      if (translationCache.size >= CACHE_MAX_SIZE) {
        const firstKey = translationCache.keys().next().value;
        if (firstKey) translationCache.delete(firstKey);
      }
      translationCache.set(cacheKey, translated);
      console.log(`📞 Voice translate: ${normalizedLang} translation completed (${text.length} → ${translated.length} chars)`);
      return translated;
    }
    return text;
  } catch (error: any) {
    if (error.name === "AbortError") {
      console.error(`📞 Voice translate: timeout after ${TRANSLATE_TIMEOUT_MS}ms for lang=${normalizedLang}, falling back to original`);
    } else {
      console.error(`📞 Voice translate error (lang=${normalizedLang}): ${error.message}`);
    }
    return text;
  }
}
