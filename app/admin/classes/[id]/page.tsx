import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { MaterialForm } from "@/components/MaterialForm";
import { addLesson, addMaterial, addPaper, addQuiz, deleteLesson, deleteMaterial, importMcqPaper } from "@/app/actions";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { addMonths, monthName, monthOf, showTime } from "@/lib/time";
import { zoomOn } from "@/lib/zoom";

const KIND: Record<string, string> = { video: "Video", file: "Notes", link: "Link", notice: "Notice" };
export default async function ManageClass({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const [c] = /^\d{1,9}$/.test(id) ? await q("SELECT * FROM classes WHERE id=$1", [Number(id)]) : [];
  if (!c) notFound();
  const [lessons, items, quizzes, papers] = await Promise.all([
    q("SELECT l.*,(SELECT count(*)::int FROM joins j WHERE j.lesson_id=l.id) AS joined FROM lessons l WHERE class_id=$1 ORDER BY starts_at DESC LIMIT 100", [c.id]),
    q("SELECT id,month,kind,title,created_at FROM materials WHERE class_id=$1 ORDER BY month DESC, id DESC LIMIT 300", [c.id]),
    q("SELECT z.id,z.month,z.title,z.published,(SELECT count(*)::int FROM attempts a WHERE a.quiz_id=z.id) AS n FROM quizzes z WHERE z.class_id=$1 ORDER BY z.id DESC LIMIT 200", [c.id]),
    q("SELECT p.id,p.month,p.title,p.max_marks,(SELECT count(*)::int FROM paper_submissions s WHERE s.paper_id=p.id) AS n,(SELECT count(*)::int FROM paper_submissions s WHERE s.paper_id=p.id AND s.marked_at IS NULL) AS pending FROM papers p WHERE p.class_id=$1 ORDER BY p.id DESC LIMIT 200", [c.id]),
  ]);
  const now = monthOf(new Date()), months = [...new Set([...lessons.map((l) => monthOf(l.starts_at)), ...items.map((m) => m.month), ...quizzes.map((z) => z.month), ...papers.map((p) => p.month)])].sort().reverse();
  const pick = [-1, 0, 1].map((n) => addMonths(now, n)).map((m) => ({ value: m, label: monthName(m) }));
  const remove = (action: typeof deleteLesson, rowId: number, what: string) => <details><summary>Delete</summary>{what === "live class" && <p className="hint">Its attendance is deleted too.</p>}<ActionForm action={action} submit={`Delete this ${what}`} tone="danger"><input type="hidden" name="id" value={rowId} /></ActionForm></details>;
  return <>
    <p><Link href="/admin/classes">Classes</Link></p>
    <div className="row between"><h1>{c.name}</h1><Link className="btn quiet gap" href={`/admin/attendance/${c.id}`}>Attendance</Link></div>
    <div className="cols">
      <div className="card stack"><h2 className="flush">Add a live class</h2><ActionForm action={addLesson} submit="Add live class"><input type="hidden" name="class" value={c.id} />
        <label>Title<input name="title" required maxLength={100} /></label>
        <label>Starts (Sri Lanka time)<input name="start" type="datetime-local" required /></label>
        <label>Length in minutes<input name="mins" type="number" min={10} max={600} defaultValue={120} required /></label>
        {zoomOn() ? <p className="hint">A Zoom meeting is created for you. Each student gets their own link.</p>
          : <><label>Meeting link<input name="link" type="url" required placeholder="https://" /></label>
            <p className="hint">Zoom is not connected, so all paid students get this same link and could share it.</p></>}
      </ActionForm></div>
      <div className="card stack"><h2 className="flush">Add a video, notes or link</h2>
        <MaterialForm action={addMaterial} classId={c.id} now={now} months={pick} /></div>
      <div className="card stack"><h2 className="flush">Add a quiz</h2><ActionForm action={addQuiz} submit="Create and add questions"><input type="hidden" name="class" value={c.id} />
        <label>Title<input name="title" required maxLength={120} /></label>
        <label>Month<select name="month" defaultValue={now}>{pick.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select></label>
        <label>Time limit in minutes (optional)<input name="minutes" type="number" min={1} max={600} /></label>
        <label>Closes at (optional, Sri Lanka time)<input name="closes" type="datetime-local" /></label>
      </ActionForm></div>
      <div className="card stack"><h2 className="flush">Import MCQ Paper (PDF → Quiz)</h2>
        <p className="hint flush">Upload an MCQ paper PDF and the LMS creates the quiz questions automatically. You can review answers before publishing.</p>
        <ActionForm action={importMcqPaper} submit="Import MCQ PDF"><input type="hidden" name="class" value={c.id} />
          <label>Title<input name="title" required maxLength={120} placeholder="Term 1 MCQ Paper" /></label>
          <label>Month<select name="month" defaultValue={now}>{pick.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select></label>
          <label>MCQ PDF file (max 20 MB)<input name="pdf" type="file" accept="application/pdf" /></label>
          <details><summary>Or paste question text (for scanned PDFs)</summary>
            <label>Paste text<textarea name="rawText" rows={5} placeholder={"1. Question text?\n(1) Option A\n(2) Option B\n(3) Option C\n(4) Option D\n\nAnswer Key:\n1. 2"} /></label>
          </details>
          <label>Time limit in minutes (optional)<input name="minutes" type="number" min={1} max={600} /></label>
          <label>Closes at (optional, Sri Lanka time)<input name="closes" type="datetime-local" /></label>
        </ActionForm></div>
      <div className="card stack"><h2 className="flush">Add an Essay Paper (PDF)</h2>
        <p className="hint flush">Upload the exam paper PDF. Students upload photos of their handwritten answers for you to mark.</p>
        <ActionForm action={addPaper} submit="Upload essay paper"><input type="hidden" name="class" value={c.id} />
          <label>Title<input name="title" required maxLength={120} placeholder="Essay Paper 01" /></label>
          <label>Month<select name="month" defaultValue={now}>{pick.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select></label>
          <label>Exam paper PDF (max 20 MB)<input name="file" type="file" accept="application/pdf" required /></label>
          <label>Max marks<input name="maxMarks" type="number" min={1} max={1000} defaultValue={100} required /></label>
          <label>Instructions (optional)<textarea name="instructions" rows={2} maxLength={1000} placeholder="Answer any 4 questions." /></label>
          <label>Closes at (optional, Sri Lanka time)<input name="closes" type="datetime-local" /></label>
        </ActionForm></div>
    </div>
    {!months.length && <p>Nothing in this class yet. Students will see what you add above.</p>}
    {months.map((m) => <section key={m}><h2>{monthName(m)}</h2><div className="card tight">
      {lessons.filter((l) => monthOf(l.starts_at) === m).map((l) => <div className="lesson" key={"l" + l.id}><span><span className="tag wait">Live</span> <strong>{l.title}</strong><br /><span className="hint">{showTime(l.starts_at)}, {l.zoom_meeting_id ? "own link per student" : "shared link"}{l.joined > 0 && `, ${l.joined} joined`}</span></span>{remove(deleteLesson, l.id, "live class")}</div>)}
      {papers.filter((p) => p.month === m).map((p) => <div className="lesson" key={"p" + p.id}><span><span className="tag paper-tag">Essay</span> <Link href={`/admin/papers/${p.id}`}>{p.title}</Link></span><span className="hint">{p.n} submitted{p.pending > 0 ? `, ${p.pending} to mark` : ""}</span></div>)}
      {quizzes.filter((z) => z.month === m).map((z) => <div className="lesson" key={"q" + z.id}><span><span className="tag good">Quiz</span> <Link href={`/admin/quizzes/${z.id}`}>{z.title}</Link></span><span className="hint">{z.published ? `${z.n} ${z.n === 1 ? "student has" : "students have"} started` : "Draft, students can’t see it"}</span></div>)}
      {items.filter((x) => x.month === m).map((x) => <div className="lesson" key={x.id}><span><span className="tag">{KIND[x.kind]}</span> {x.kind === "notice" ? <strong>{x.title}</strong> : <a href={`/open/${x.id}`} target="_blank" rel="noreferrer">{x.title}</a>}</span>{remove(deleteMaterial, x.id, KIND[x.kind].toLowerCase())}</div>)}
    </div></section>)}
  </>;
}
