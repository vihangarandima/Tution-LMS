"use client";
import { useState } from "react";
import { ActionForm, type Result } from "./ActionForm";

const KINDS = [["video", "Video"], ["file", "Notes or paper (PDF or photo)"], ["link", "Link"], ["notice", "Notice"]] as const;
export function MaterialForm({ action, classId, months, now }: { action: (p: Result, d: FormData) => Promise<Result>; classId: number; months: { value: string; label: string }[]; now: string }) {
  const [kind, setKind] = useState<string>("video");
  return <div className="stack">
    <label>What to add<select value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
    <ActionForm key={kind} action={action} submit="Add to class">
      <input type="hidden" name="class" value={classId} /><input type="hidden" name="kind" value={kind} />
      <label>Title<input name="title" required maxLength={120} /></label>
      <label>Month<select name="month" defaultValue={now}>{months.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select></label>
      {kind === "video" && <><label>Video link<input name="url" type="url" required placeholder="https://" /></label><p className="hint">Upload the video to YouTube as Unlisted, or to Vimeo or Google Drive, then paste its link.</p></>}
      {kind === "link" && <label>Link<input name="url" type="url" required placeholder="https://" /></label>}
      {kind === "file" && <><label>File<input name="file" type="file" accept="application/pdf,image/jpeg,image/png" required /></label><p className="hint">PDF, JPG or PNG, up to 20 MB.</p></>}
      {kind === "notice" && <label>Notice<textarea name="body" rows={4} required maxLength={5000} /></label>}
    </ActionForm>
  </div>;
}
