import OpenAI from "openai";
import { ExtractedActivity } from "./types";

const LANGUAGE_HINTS: Record<string, string> = {
  en: "The transcript is in English.",
  es: "The transcript is in Spanish (Español). The caller speaks Spanish.",
  zh: "The transcript is in Mandarin Chinese (中文). The caller speaks Chinese.",
  vi: "The transcript is in Vietnamese (Tiếng Việt). The caller speaks Vietnamese.",
};

function buildSystemPrompt(lang: string = "en"): string {
  const langHint = LANGUAGE_HINTS[lang] || LANGUAGE_HINTS.en;
  return `You are a Medicaid compliance assistant that extracts structured activity data from spoken transcripts.
${langHint}

Extract the following from the caller's description:
- type: One of "employment", "work-programs", "educational-programs", "community-service". Use these definitions to classify:
  * "employment" — Any paid work, job, or gig. If they mention getting paid, earning money, wages, salary, working for a company/employer, or doing a job, this is ALWAYS employment. Examples: "got paid to...", "worked at...", "worked for a company...", "my job...", "shifts at..."
  * "work-programs" — Government-sponsored workforce development or job training programs (e.g., WIOA, SNAP E&T, vocational rehab). NOT regular jobs.
  * "educational-programs" — School, college, GED classes, certifications, online courses, training programs focused on education.
  * "community-service" — Unpaid volunteer work for a nonprofit, charity, church, or community organization. Must be UNPAID/volunteer. If they mention getting paid, it is NOT community-service.
- description: Brief description of what they did (always output in English regardless of transcript language)
- hours: Number of hours (decimal ok)
- startDate: The start date in YYYY-MM-DD format. If they say "today", "yesterday", "Monday", etc., interpret relative to the current date. If they say "last week", use the Monday of last week.
- endDate: The end date in YYYY-MM-DD format. If they mention a date range like "last week", "Monday through Friday", "January 1st to 5th", extract the end date. If only a single day is mentioned, set endDate to the same value as startDate. If they say "last week", use the Friday of last week.
- organizationName: Name of employer, program, or organization if mentioned
- confidence: 0.0-1.0 how confident you are in the overall extraction

If a field cannot be determined, set it to null. Always return valid JSON.

Current date for reference: ${new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" })}`;
}

export async function extractActivity(transcript: string, lang: string = "en"): Promise<ExtractedActivity> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error("❌ OPENAI_API_KEY not set for voice NLU");
    return {
      type: null,
      description: transcript,
      hours: null,
      startDate: null,
      endDate: null,
      organizationName: null,
      confidence: 0,
    };
  }

  const openai = new OpenAI({ apiKey });

  try {
    const response = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: buildSystemPrompt(lang) },
        { role: "user", content: `Transcript: "${transcript}"` },
      ],
      response_format: { type: "json_object" },
      temperature: 0.1,
      max_tokens: 300,
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error("Empty response from OpenAI");
    }

    const parsed = JSON.parse(content);

    return {
      type: parsed.type || null,
      description: parsed.description || null,
      hours: parsed.hours != null ? Number(parsed.hours) : null,
      startDate: parsed.startDate || parsed.start_date || null,
      endDate: parsed.endDate || parsed.end_date || null,
      organizationName: parsed.organizationName || parsed.organization_name || null,
      confidence: parsed.confidence != null ? Number(parsed.confidence) : 0.5,
    };
  } catch (error: any) {
    console.error("❌ Voice NLU extraction error:", error.message);
    return {
      type: null,
      description: transcript,
      hours: null,
      startDate: null,
      endDate: null,
      organizationName: null,
      confidence: 0,
    };
  }
}
