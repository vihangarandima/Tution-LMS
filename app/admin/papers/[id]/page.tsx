import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { deletePaper, markPaper } from "@/app/actions";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { getPaper } from "@/lib/papers";
import { showPhone } from "@/lib/phone";
import { percent } from "@/lib/quiz";
import { monthName, showTime } from "@/lib/time";

export default async function AdminPaperPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const p = await getPaper((await params).id);
  if (!p) notFound();
  const [subs, pages, waiting] = await Promise.all([
    q<{ id: number; user_id: number; name: string; phone: string; submitted_at: Date; marks: number | null; feedback: string | null; marked_at: Date | null }>(
      `SELECT s.id, s.user_id, u.name, u.phone, s.submitted_at, s.marks, s.feedback, s.marked_at
       FROM paper_submissions s JOIN users u ON u.id = s.user_id
       WHERE s.paper_id = $1
       ORDER BY s.marked_at IS NOT NULL, s.submitted_at DESC`,
      [p.id],
    ),
    q<{ id: number; submission_id: number; pos: number }>(
      `SELECT pg.id, pg.submission_id, pg.pos
       FROM paper_pages pg JOIN paper_submissions s ON s.id = pg.submission_id
       WHERE s.paper_id = $1 ORDER BY pg.pos, pg.id`,
      [p.id],
    ),
    q<{ id: number; name: string }>(
      `SELECT u.id, u.name FROM access a JOIN users u ON u.id = a.user_id
       WHERE a.class_id = $1 AND a.month = $2
         AND NOT EXISTS (SELECT 1 FROM paper_submissions s WHERE s.paper_id = $3 AND s.user_id = u.id)
       ORDER BY u.name`,
      [p.class_id, p.month, p.id],
    ),
  ]);

  return <>
    <p><Link href={`/admin/classes/${p.class_id}`}>Back to {p.class}</Link></p>
    <h1>{p.title}</h1>
    <section className="card stack">
      <div className="row between">
        <span className="hint">Essay Paper · {monthName(p.month)} · Max {p.max_marks} marks{p.closes_at ? ` · ${p.closed ? "Closed" : "Closes"} ${showTime(p.closes_at)}` : ""}</span>
        <span className="tag">{subs.length} submitted</span>
      </div>
      {p.instructions && <p className="pre flush">{p.instructions}</p>}
      <div className="row">
        <a className="btn" href={`/paper-file/${p.id}`} target="_blank" rel="noreferrer">Open Exam Paper (PDF)</a>
      </div>
    </section>

    <h2>Submissions ({subs.length})</h2>
    {!subs.length && <p className="hint">No student has uploaded answer sheets yet.</p>}
    {subs.map((s) => {
      const myPages = pages.filter((pg) => pg.submission_id === s.id);
      return <section className="card stack" key={s.id}>
        <div className="row between">
          <div>
            <h3>{s.name}</h3>
            <span className="hint">{showPhone(s.phone)} · Sent {showTime(s.submitted_at)} · {myPages.length} page{myPages.length === 1 ? "" : "s"}</span>
          </div>
          <span className={`tag ${s.marked_at ? "good" : "wait"}`}>
            {s.marked_at ? `${s.marks} / ${p.max_marks} (${percent(s.marks!, p.max_marks)}%)` : "Needs marking"}
          </span>
        </div>
        <div className="paper-pages">
          {myPages.map((pg, i) => <figure key={pg.id} className="paper-page">
            <a href={`/paper-page/${pg.id}`} target="_blank" rel="noreferrer">
              <img src={`/paper-page/${pg.id}`} alt={`${s.name} page ${i + 1}`} />
            </a>
            <figcaption className="hint">Page {i + 1}</figcaption>
          </figure>)}
        </div>
        <ActionForm action={markPaper} submit={s.marked_at ? "Update mark" : "Save mark"}>
          <input type="hidden" name="paper" value={p.id} />
          <input type="hidden" name="submission" value={s.id} />
          <div className="row" style={{ alignItems: "end" }}>
            <label style={{ maxWidth: 160 }}>Marks (out of {p.max_marks})<input name="marks" type="number" min={0} max={p.max_marks} step={1} defaultValue={s.marks ?? ""} required /></label>
            <label style={{ flex: "1 1 240px" }}>Feedback (optional)<input name="feedback" maxLength={2000} defaultValue={s.feedback ?? ""} placeholder="Good structure, expand point 3..." /></label>
          </div>
        </ActionForm>
      </section>;
    })}

    {waiting.length > 0 && <div className="card"><strong>Paid but not submitted ({waiting.length})</strong><p className="flush hint">{waiting.map((w) => w.name).join(", ")}</p></div>}

    <details><summary>Delete this essay paper</summary><div className="card stack">
      <p className="flush">This deletes the PDF paper and all student answer sheets and marks. It cannot be undone.</p>
      <ActionForm action={deletePaper} submit="Delete essay paper" tone="danger"><input type="hidden" name="id" value={p.id} /></ActionForm>
    </div></details>
  </>;
}
