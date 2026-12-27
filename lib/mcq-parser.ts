export type ParsedQuestion = {
  text: string;
  options: string[];
  correct: number;
  hasAnswer: boolean;
};

const letterToIdx = (tok: string): number | null => {
  const clean = tok.replace(/[().:\-\s]/g, "").toUpperCase();
  if (/^[1-5]$/.test(clean)) return Number(clean) - 1;
  const code = clean.charCodeAt(0);
  if (clean.length === 1 && code >= 65 && code <= 69) return code - 65; // A-E
  return null;
};

/** Extracts an answer-key map (1-based question number -> 0-based option index) from a trailing section. */
function extractAnswerKey(raw: string): { body: string; answers: Map<number, number> } {
  const answers = new Map<number, number>();
  const keyMatch = raw.match(/\n\s*(?:answer\s*key|answers|marking\s*scheme|correct\s*answers)\s*[:\-]?\s*\n([\s\S]+)$/i);
  if (!keyMatch) return { body: raw, answers };
  const keyText = keyMatch[1];
  const pairRe = /\b(\d{1,3})\s*[.):\-]?\s*\(?([1-5A-Ea-e])\)?(?=\s|,|;|$)/g;
  let m: RegExpExecArray | null;
  while ((m = pairRe.exec(keyText)) !== null) {
    const qNum = Number(m[1]);
    const idx = letterToIdx(m[2]);
    if (qNum >= 1 && qNum <= 500 && idx !== null) answers.set(qNum, idx);
  }
  return { body: answers.size ? raw.slice(0, keyMatch.index) : raw, answers };
}

/** Splits an option block line like "(1) Foo  (2) Bar  (3) Baz" into labeled options. */
function splitInlineOptions(line: string): { label: string; text: string }[] | null {
  const re = /(?:^|\s)\(?([1-5A-Ea-e])[\).](?=\s)/g;
  const matches: { index: number; len: number; label: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    const start = m.index + (m[0].startsWith(" ") || m[0].startsWith("\t") ? 1 : 0);
    matches.push({ index: start, len: m[0].length - (start - m.index), label: m[1] });
  }
  if (matches.length < 2) return null;
  const out: { label: string; text: string }[] = [];
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index + matches[i].len;
    const end = i + 1 < matches.length ? matches[i + 1].index : line.length;
    out.push({ label: matches[i].label, text: line.slice(start, end).trim() });
  }
  // Ensure labels are sequential (1,2,... or A,B,...)
  const first = letterToIdx(out[0].label);
  if (first !== 0) return null;
  for (let i = 1; i < out.length; i++) {
    if (letterToIdx(out[i].label) !== i) return null;
  }
  return out;
}

/**
 * Parses MCQ questions from plain text (extracted from a PDF or pasted by the teacher).
 * Supports numbered questions (`1.`, `Q1.`, `1)`), options `(1)..(5)` or `(a)..(e)` or `A..E`,
 * inline or multi-line options, inline `Ans: 2` / `Answer: B`, and trailing Answer Key sections.
 */
export function parseMcqText(input: string): ParsedQuestion[] {
  const normalized = input.replace(/\u0000/g, "").replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ").trim();
  if (!normalized) return [];
  const { body, answers } = extractAnswerKey(normalized);
  const lines = body.split("\n").map((l) => l.trim()).filter(Boolean);

  type Block = { num: number; lines: string[] };
  const blocks: Block[] = [];
  const qStartRe = /^(?:Q(?:uestion)?\s*)?(\d{1,3})\s*[.):\-]\s*(.*)$/i;
  let expected = 1;

  for (const line of lines) {
    const m = line.match(qStartRe);
    // Avoid treating numbered option lines like "1) Foo" inside a question as a new question
    const looksLikeOption = /^[1-5][).]\s/.test(line) && blocks.length > 0 && blocks[blocks.length - 1].num >= 1 && Number(m?.[1]) !== expected;
    if (m && !looksLikeOption) {
      const n = Number(m[1]);
      if (n === expected || (blocks.length === 0 && n === 1) || (n > expected && n <= expected + 5)) {
        blocks.push({ num: n, lines: m[2] ? [m[2]] : [] });
        expected = n + 1;
        continue;
      }
    }
    if (blocks.length > 0) blocks[blocks.length - 1].lines.push(line);
  }

  const results: ParsedQuestion[] = [];
  const singleOptRe = /^\(?([1-5A-Ea-e])[\).:]\s+(.+)$/;
  const inlineAnsRe = /^(?:ans(?:wer)?|correct(?:\s+answer)?)\s*[:\-]?\s*\(?([1-5A-Ea-e])\)?\.?$/i;

  for (const block of blocks) {
    const qLines: string[] = [];
    const options: string[] = [];
    let inlineCorrect: number | null = null;

    for (const line of block.lines) {
      const ansM = line.match(inlineAnsRe);
      if (ansM) {
        const idx = letterToIdx(ansM[1]);
        if (idx !== null) inlineCorrect = idx;
        continue;
      }
      const inline = splitInlineOptions(line);
      if (inline && options.length === 0) {
        for (const o of inline) options.push(o.text.slice(0, 300));
        continue;
      }
      const optM = line.match(singleOptRe);
      if (optM) {
        const idx = letterToIdx(optM[1]);
        if (idx === options.length && options.length < 5) {
          options.push(optM[2].trim().slice(0, 300));
          continue;
        }
      }
      if (options.length > 0 && options.length <= 5) {
        options[options.length - 1] = `${options[options.length - 1]} ${line}`.trim().slice(0, 300);
      } else {
        qLines.push(line);
      }
    }

    const text = qLines.join("\n").trim().slice(0, 2000);
    if (!text || options.length < 2) continue;
    const keyCorrect = answers.get(block.num);
    const chosen = inlineCorrect ?? keyCorrect;
    const hasAnswer = chosen !== undefined && chosen >= 0 && chosen < options.length;
    results.push({ text, options, correct: hasAnswer ? chosen : 0, hasAnswer });
  }
  return results;
}
