"use client";
import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";

export type Result = { ok?: string; error?: string } | null;

/** A form that shows the action's answer, keeps what was typed on an error and clears on success. */
export function ActionForm({ action, submit, children, tone, className }: {
  action: (prev: Result, data: FormData) => Promise<Result>; submit: string; children?: ReactNode; tone?: "quiet" | "danger"; className?: string;
}) {
  const [state, run, busy] = useActionState(action, null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) form.current?.reset(); }, [state]);
  return (
    <form ref={form} className={className ?? "stack"} onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); startTransition(() => run(d)); }}>
      {children}
      <button className={`btn ${tone ?? ""}`} disabled={busy}>{busy ? "Please wait…" : submit}</button>
      {state?.error && <p className="note bad" role="alert">{state.error}</p>}
      {state?.ok && <p className="note good" role="status">{state.ok}</p>}
    </form>
  );
}
