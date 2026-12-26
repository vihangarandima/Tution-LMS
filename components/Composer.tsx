"use client";
import { startTransition, useActionState, useState } from "react";
import type { Result } from "./ActionForm";

type T = { name: string; language: string; body: string; vars: string[] };
type A = { key: string; label: string; count: number };

export function Composer({ templates, audiences, live, action }: {
  templates: T[]; audiences: A[]; live: boolean; action: (prev: Result, d: FormData) => Promise<Result>;
}) {
  const [who, setWho] = useState("");
  const [ti, setTi] = useState(0);
  const [vars, setVars] = useState<Record<string, string>>({});
  const [review, setReview] = useState(false);
  const [key] = useState(() => crypto.randomUUID());
  const [state, run, busy] = useActionState(action, null);
  const t = templates[ti], a = audiences.find((x) => x.key === who);
  const text = t.body.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (vars[k]?.trim() ? vars[k].replaceAll("{name}", "Kamal") : `[${k}]`));
  const ready = !!a?.count && t.vars.every((v) => vars[v]?.trim());
  const people = a ? `${a.count} ${a.count === 1 ? "person" : "people"}` : "";
  const send = () => {
    const d = new FormData();
    d.set("key", key); d.set("audience", who); d.set("template", `${t.name}|${t.language}`); d.set("vars", JSON.stringify(vars)); d.set("count", String(a!.count));
    startTransition(() => run(d));
  };
  return (
    <div className="stack">
      <fieldset className="stack plain" disabled={review}>
        <label>Send to
          <select value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Choose who gets it</option>
            {audiences.map((x) => <option key={x.key} value={x.key}>{x.label} ({x.count})</option>)}
          </select>
        </label>
        <label>Message
          <select value={ti} onChange={(e) => { setTi(Number(e.target.value)); setVars({}); }}>
            {templates.map((x, i) => <option key={x.name + x.language} value={i}>{x.name.replaceAll("_", " ")} ({x.language})</option>)}
          </select>
        </label>
        {t.vars.map((v) => (
          <label key={v}>Fill in [{v}]
            <input value={vars[v] ?? ""} maxLength={300} onChange={(e) => setVars({ ...vars, [v]: e.target.value })} />
          </label>
        ))}
        {t.vars.length > 0 && <p className="hint">Type {"{name}"} to put in each student’s own name.</p>}
      </fieldset>
      <div><p className="hint">Preview</p><p className="bubble">{text}</p></div>
      {!review
        ? <button className="btn" disabled={!ready} onClick={() => setReview(true)}>Review</button>
        : <div className="row">
            <button className="btn" disabled={busy} onClick={send}>{busy ? "Starting…" : live ? `Send to ${people}` : `Test with ${people}`}</button>
            <button className="btn quiet" disabled={busy} onClick={() => setReview(false)}>Go back</button>
          </div>}
      {a?.count === 0 && <p className="note bad">No one in this group can be messaged yet.</p>}
      {state?.error && <p className="note bad" role="alert">{state.error}</p>}
    </div>
  );
}
