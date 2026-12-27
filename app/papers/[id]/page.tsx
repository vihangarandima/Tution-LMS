import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { submitPaper } from "@/app/actions";
import { requireUser } from "@/lib/auth";
import { getSubmission, studentPaper } from "@/lib/papers";
import { percent } from "@/lib/quiz";
import { monthName, showTime } from "@/lib/time";

export default async function StudentPaperPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser(), { id } = await params;
  if (u.role === "admin") redirect(`/admin/papers/${id}`);
  const { p, pay } = await studentPaper(u, id);
  if (!p) redirect(pay ?? "/classes");
  const sub = await getSubmission(p.id, u.id);

  return <>
    <p><Link href={`/classes/${p.class_id}?month=${p.month}`}>Back to {p.class}</Link></p>
    <h1>{p.title}</h1>
    <section className="card stack">
      <div className="row between">
        <span className="hint">Essay Paper · {monthName(p.month)} · Max {p.max_marks} marks{p.closes_at ? ` · ${p.closed ? "Closed" : "Due"} ${showTime(p.closes_at)}` : ""}</span>
        <span className={`tag ${sub?.marked_at ? "good" : sub ? "wait" : ""}`}>
          {sub?.marked_at ? `Marked: ${sub.marks}/${p.max_marks}` : sub ? "Submitted" : p.closed ? "Closed" : "Not submitted"}
        </span>
      </div>
      {p.instructions && <p className="pre flush">{p.instructions}</p>}
      <div className="row">
        <a className="btn" href={`/paper-file/${p.id}`} target="_blank" rel="noreferrer">Open Exam Paper (PDF)</a>
      </div>
    </section>

    {sub?.marked_at && <section className="card stack">
      <p className="hint flush">Your mark</p>
      <p className="mark">{sub.marks} / {p.max_marks} <span className="hint">({percent(sub.marks!, p.max_marks)}%)</span></p>
      {sub.feedback && <div className="note good"><p className="flush pre"><strong>Teacher feedback:</strong><br />{sub.feedback}</p></div>}
    </section>}

    {!sub?.marked_at && !p.closed && <section className="card stack">
      <h2 className="flush">{sub ? "Replace your answer photos" : "Upload your answers"}</h2>
      <p className="hint flush">Write your answers on paper, take clear photos (JPG or PNG, up to 10 pages, max 5 MB each), and upload them here.</p>
      <ActionForm action={submitPaper} submit={sub ? "Upload new photos" : "Submit answers"}>
        <input type="hidden" name="paper" value={p.id} />
        <label>Answer sheet photos<input name="pages" type="file" accept="image/jpeg,image/png" multiple required /></label>
      </ActionForm>
    </section>}

    {sub && sub.pages.length > 0 && <section className="card stack">
      <div className="row between">
        <h2 className="flush">Your submitted pages ({sub.pages.length})</h2>
        <span className="hint">Sent {showTime(sub.submitted_at)}</span>
      </div>
      <div className="paper-pages">
        {sub.pages.map((pg, i) => <figure key={pg.id} className="paper-page">
          <a href={`/paper-page/${pg.id}`} target="_blank" rel="noreferrer">
            <img src={`/paper-page/${pg.id}`} alt={`Answer page ${i + 1}`} />
          </a>
          <figcaption className="hint">Page {i + 1}</figcaption>
        </figure>)}
      </div>
    </section>}
  </>;
}
