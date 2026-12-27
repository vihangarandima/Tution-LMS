import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { markAttendance } from "@/app/actions";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { hasAccess } from "@/lib/payments";
import { monthOf, showClock, showTime } from "@/lib/time";

export default async function AttendPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ code?: string }>;
}) {
  const u = await requireUser();
  const lessonId = Number((await params).id);
  const code = String((await searchParams).code ?? "").trim();

  const [l] = Number.isInteger(lessonId) && lessonId > 0
    ? await q<{
        id: number; class_id: number; class_name: string; title: string;
        starts_at: Date; checkin_code: string | null; checkin_until: Date | null; open: boolean;
      }>(
        `SELECT l.id, l.class_id, c.name AS class_name, l.title, l.starts_at,
                l.checkin_code, l.checkin_until, COALESCE(l.checkin_until > now(), false) AS open
         FROM lessons l JOIN classes c ON c.id = l.class_id WHERE l.id = $1`,
        [lessonId],
      )
    : [];

  if (!l || !code || l.checkin_code !== code) {
    return (
      <div className="narrow">
        <h1>Attendance link invalid</h1>
        <div className="card stack">
          <p className="flush">This check-in link is wrong or has been replaced. Ask your teacher for the latest link in Zoom chat.</p>
          <Link className="btn quiet" href="/classes">Back to My classes</Link>
        </div>
      </div>
    );
  }

  if (u.role === "admin") redirect(`/admin/attendance/${l.class_id}?month=${monthOf(l.starts_at)}`);

  const month = monthOf(l.starts_at);
  const paid = await hasAccess(u.id, l.class_id, month);
  if (!paid) {
    return (
      <div className="narrow">
        <h1>{l.title}</h1>
        <div className="card locked stack">
          <p className="flush">You need to pay for <strong>{l.class_name}</strong> ({month}) before marking attendance.</p>
          <Link className="btn" href={`/pay/${l.class_id}?month=${month}`}>Pay now</Link>
        </div>
      </div>
    );
  }

  const [existing] = await q<{ checked_in_at: Date | null }>(
    "SELECT checked_in_at FROM joins WHERE lesson_id=$1 AND user_id=$2",
    [l.id, u.id],
  );

  return (
    <div className="narrow">
      <p><Link href={`/classes/${l.class_id}?month=${month}`}>Back to {l.class_name}</Link></p>
      <h1>{l.title}</h1>
      <div className="card stack">
        <p className="hint flush">{l.class_name} · {showTime(l.starts_at)}</p>
        {existing?.checked_in_at ? (
          <>
            <div className="note good">
              <strong>Attendance marked!</strong> You checked in as <strong>{u.name}</strong> at {showClock(existing.checked_in_at)}.
            </div>
            <Link className="btn quiet" href={`/classes/${l.class_id}?month=${month}`}>Return to class</Link>
          </>
        ) : !l.open ? (
          <>
            <div className="note bad">This attendance link has closed{l.checkin_until ? ` (closed at ${showClock(l.checkin_until)})` : ""}.</div>
            <Link className="btn quiet" href={`/classes/${l.class_id}?month=${month}`}>Return to class</Link>
          </>
        ) : (
          <>
            <p className="flush">Tap below to mark your attendance as <strong>{u.name}</strong>. Link closes at <strong>{showClock(l.checkin_until!)}</strong>.</p>
            <ActionForm action={markAttendance} submit="I’m here — Mark attendance">
              <input type="hidden" name="lesson" value={l.id} />
              <input type="hidden" name="code" value={code} />
            </ActionForm>
          </>
        )}
      </div>
    </div>
  );
}
