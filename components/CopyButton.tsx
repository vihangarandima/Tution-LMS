"use client";
import { useState } from "react";

export function CopyButton({ text, label = "Copy link" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* fallback: user can select input */
    }
  };
  return (
    <button type="button" className={`btn ${copied ? "" : "quiet"}`} onClick={copy}>
      {copied ? "Copied!" : label}
    </button>
  );
}
