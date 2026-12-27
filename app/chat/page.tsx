import { ActionForm } from "@/components/ActionForm";
import { ChatRefresh } from "@/components/ChatRefresh";
import { sendChat } from "@/app/actions";
import { requireUser } from "@/lib/auth";
import { getChatMessages } from "@/lib/chat";
import { teacher } from "@/lib/teacher";
import { showTime } from "@/lib/time";
import { redirect } from "next/navigation";

export default async function StudentChatPage() {
  const u = await requireUser();
  if (u.role === "admin") redirect("/admin/chat");
  const messages = await getChatMessages(u.id, "student");

  return <>
    <ChatRefresh newest={messages.at(-1)?.id} />
    <h1>Ask the teacher</h1>
    <p className="hint gap">Private chat with {teacher.name}. Send your questions about lessons or papers anytime.</p>
    <div className="card chat-box">
      <div className="chat-list">
        {!messages.length && <p className="hint" style={{ textAlign: "center", paddingBlock: 28 }}>No messages yet. Say hello or ask a question below!</p>}
        {messages.map((m) => {
          const mine = m.sender_role === "student";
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
        <ActionForm action={sendChat} submit="Send" key={messages.filter((m) => m.sender_role === "student").length}>
          <label className="sr-only" htmlFor="chat-body">Your message</label>
          <textarea id="chat-body" name="body" rows={2} maxLength={2000} placeholder="Type your question…" />
          <label className="hint" style={{ fontWeight: 500 }}>Attach image (optional, JPG/PNG, max 5 MB)<input name="image" type="file" accept="image/jpeg,image/png" /></label>
        </ActionForm>
      </div>
    </div>
  </>;
}
