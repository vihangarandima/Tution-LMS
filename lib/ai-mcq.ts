import type { ParsedQuestion } from "./mcq-parser.ts";

export const aiMcqOn = () => !!process.env.GEMINI_API_KEY?.trim();

const PROMPT = `Extract ALL multiple-choice questions (MCQs) from this exam paper PDF.
Return a JSON array ONLY (no markdown, no explanation). Each item must have:
- "text": string (the exact question text, preserving exact Sinhala, Tamil, or English Unicode)
- "options": string[] (2 to 5 answer choices, without option markers like (1), (a), A., etc.)
- "correct": number (0-based index of the correct answer if an answer key is included in the PDF; otherwise 0)
- "hasAnswer": boolean (true only if the PDF explicitly marks the correct answer or contains an answer key for that question)

Handle any layout including 2-column exam papers, scanned images, tables, Roman numerals, or Sinhala/Tamil letters such as (අ)(ආ)(ඇ)(ඈ).
Do not invent questions. Keep exact wording in the original language.`;

/** Validates and normalizes the JSON returned by Gemini into safe ParsedQuestion items. */
export function normalizeAiQuestions(raw: unknown): ParsedQuestion[] {
  if (!Array.isArray(raw)) return [];
  const out: ParsedQuestion[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const text = String(rec.text ?? "").replace(/\u0000/g, "").trim().slice(0, 2000);
    if (!text || !Array.isArray(rec.options)) continue;
    const options = rec.options
      .map((o) => String(o ?? "").replace(/\u0000/g, "").trim().slice(0, 300))
      .filter(Boolean)
      .slice(0, 5);
    if (options.length < 2) continue;
    const rawCorrect = Number(rec.correct);
    const hasAnswer = Boolean(rec.hasAnswer) && Number.isInteger(rawCorrect) && rawCorrect >= 0 && rawCorrect < options.length;
    out.push({ text, options, correct: hasAnswer ? rawCorrect : 0, hasAnswer });
  }
  return out;
}

/** Sends a PDF buffer directly to Gemini to extract MCQ questions in any language or layout (including scanned PDFs). */
export async function extractMcqWithGemini(pdfBytes: Uint8Array): Promise<ParsedQuestion[]> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;

  const body = {
    contents: [{
      parts: [
        { text: PROMPT },
        { inlineData: { mimeType: "application/pdf", data: Buffer.from(pdfBytes).toString("base64") } },
      ],
    }],
    generationConfig: {
      temperature: 0,
      responseMimeType: "application/json",
    },
  };

  const res = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(60_000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (json as { error?: { message?: string } })?.error?.message ?? `Gemini error (${res.status})`;
    throw new Error(msg);
  }
  const text = (json as { candidates?: { content?: { parts?: { text?: string }[] } }[] })
    ?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  if (!text) return [];
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  return normalizeAiQuestions(JSON.parse(cleaned));
}
