"use client";
import { useState } from "react";
import { parseNumbers, showPhone } from "@/lib/phone";
import { ActionForm, type Result } from "./ActionForm";

export function NumberImport({ action, lists }: { action: (p: Result, d: FormData) => Promise<Result>; lists: string[] }) {
  const [text, setText] = useState("");
  const r = parseNumbers(text);
  return (
    <ActionForm action={async (p, d) => { const x = await action(p, d); if (x?.ok) setText(""); return x; }} submit={r.contacts.length ? `Save ${r.contacts.length} numbers` : "Save numbers"}>
      <label>List name<input name="list" required maxLength={60} list="lists" placeholder="2027 A/L Political Science" /></label>
      <datalist id="lists">{lists.map((l) => <option key={l} value={l} />)}</datalist>
      <label>Phone numbers
        <textarea name="numbers" rows={8} required value={text} onChange={(e) => setText(e.target.value)} placeholder={"0771234567, Kamal\n0712345678, Nimali"} />
      </label>
      <p className="hint">Paste from Excel or WhatsApp, one per line or with commas. Names are optional.</p>
      <label>Or choose a CSV or text file
        <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} />
      </label>
      {text.trim() && <div className="note">
        <strong>{r.contacts.length} numbers found</strong>{r.duplicates > 0 && `, ${r.duplicates} repeated`}
        {r.contacts.slice(0, 3).map((c) => <div key={c.phone}>{showPhone(c.phone)} {c.name}</div>)}
        {r.contacts.length > 3 && <div>and {r.contacts.length - 3} more</div>}
        {r.skipped.length > 0 && <div className="warn">{r.skipped.length} lines have no valid mobile number: {r.skipped.slice(0, 5).join(" / ")}</div>}
      </div>}
      <label className="check"><input type="checkbox" name="consent" required /> These people agreed to get WhatsApp messages from us</label>
    </ActionForm>
  );
}
