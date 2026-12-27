import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { ChatRefresh } from "@/components/ChatRefresh";
import { sendChat } from "@/app/actions";
import { requireAdmin } from "@/lib/auth";
import { getChatMessages } from "@/lib/chat";
import { q } from "@/lib/db";
import { showPhone } from "@/lib/phone";
import { showTime } from "@/lib/time";

export default async function AdminChatThread({ params }: { params: Promise<{ studentId: string }> }) {
  await requireAdmin();
  const sid = Number((await params).studentId);
  const [student] = Number.isInteger(sid) && sid > 0 ? await q<{ id: number; name: string; phone: string }>("SELECT id, name, phone FROM users WHERE id=$1 AND role='student'", [sid]) : [];
  if (!student) notFound();
  const messages = await getChatMessages(student.id, "admin");

  return <>
    <ChatRefresh newest={messages.at(-1)?.id} />
    <p><Link href="/admin/chat">Back to Student Chat</Link></p>
    <div className="row between gap">
      <div>
        <h1 style={{ marginBottom: 4 }}>{student.name}</h1>
        <span className="hint">{showPhone(student.phone)}</span>
      </div>
      <Link className="btn quiet" href={`/admin/students/${student.id}`}>Student profile</Link>
    </div>
    <div className="card chat-box">
      <div className="chat-list">
        {!messages.length && <p className="hint" style={{ textAlign: "center", paddingBlock: 28 }}>No messages with {student.name} yet.</p>}
        {messages.map((m) => {
          const mine = m.sender_role === "admin";
          return (
            <div key={m.id} className={`chat-msg ${mine ? "is-me" : "is-them"}`}>
              <div className="chat-bubble">
                <div className="chat-meta">{mine ? "You" : m.sender_name} · {showTime(m.created_at)}</div>
                {m.has_image && <a href={`/chat-image/${m.id}`} target="_blank" rel="noreferrer"><img className="chat-img" src={`/chat-image/${m.id}`} alt="Sent image" /></a>}
                {m.body && <div className="pre">{m.body}</div>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="chat-compose">
        <ActionForm action={sendChat} submit="Send reply" key={messages.filter((m) => m.sender_role === "admin").length}>
          <input type="hidden" name="student" value={student.id} />
          <label className="sr-only" htmlFor="admin-chat-body">Reply</label>
          <textarea id="admin-chat-body" name="body" rows={2} maxLength={2000} placeholder={`Reply to ${student.name}…`} />
          <label className="hint" style={{ fontWeight: 500 }}>Attach image (optional, JPG/PNG, max 5 MB)<input name="image" type="file" accept="image/jpeg,image/png" /></label>
        </ActionForm>
      </div>
    </div>
  </>;
}
