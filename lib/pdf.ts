/** Extracts plain text from a PDF byte buffer using unpdf (works in Node without native deps). */
export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  try {
    const { text } = await extractText(pdf, { mergePages: true });
    return text ?? "";
  } finally {
    await (pdf as { destroy?: () => Promise<void> }).destroy?.().catch(() => {});
  }
}
