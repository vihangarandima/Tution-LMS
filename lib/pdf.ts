/** Extracts plain text from a PDF byte buffer using unpdf (works in Node without native deps). */
export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  try {
    const { text } = await extractText(pdf, { mergePages: true });
    // PostgreSQL rejects NUL bytes (0x00) in UTF-8 text; PDF font shaping (e.g. Sinhala) can emit them.
    return (text ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  } finally {
    await (pdf as { destroy?: () => Promise<void> }).destroy?.().catch(() => {});
  }
}
