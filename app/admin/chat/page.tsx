import Link from "next/link";
import { ChatRefresh } from "@/components/ChatRefresh";
import { requireAdmin } from "@/lib/auth";
import { listChatThreads } from "@/lib/chat";
import { showPhone } from "@/lib/phone";
import { showTime } from "@/lib/time";

export default async function AdminChatInbox() {
  await requireAdmin();
  const threads = await listChatThreads();

  return <>
    <ChatRefresh seconds={8} />
    <h1>Student Chat</h1>
    <p className="hint gap">Direct questions from your students. Click any conversation to reply.</p>
    {!threads.length ? (
      <div className="card"><p className="flush hint">No student messages yet. When a student asks a question, it will show here.</p></div>
    ) : (
      <div className="card tight">
        {threads.map((t) => (
          <div className="lesson" key={t.student_id}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="row" style={{ gap: 8 }}>
                <strong><Link href={`/admin/chat/${t.student_id}`}>{t.student_name}</Link></strong>
                {t.unread > 0 && <span className="tag wait">{t.unread} new</span>}
              </div>
              <span className="hint">{showPhone(t.student_phone)} · {showTime(t.last_at)}</span>
              <p className="flush hint" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "60ch" }}>
                {t.last_sender_role === "admin" ? "You: " : ""}{t.last_body || (t.last_has_image ? "Photo" : "")}
              </p>
            </div>
            <Link className={`btn ${t.unread > 0 ? "" : "quiet"}`} href={`/admin/chat/${t.student_id}`}>
              {t.unread > 0 ? "Reply" : "Open"}
            </Link>
          </div>
        ))}
      </div>
    )}
  </>;
}
