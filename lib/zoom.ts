export const zoomOn = () => !!(process.env.ZOOM_ACCOUNT_ID && process.env.ZOOM_CLIENT_ID && process.env.ZOOM_CLIENT_SECRET);
let token = { value: "", until: 0 };

async function api(path: string, body?: unknown, method = "POST") {
  if (Date.now() > token.until) {
    const r = await fetch(`https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(process.env.ZOOM_ACCOUNT_ID!)}`, {
      method: "POST", signal: AbortSignal.timeout(15000),
      headers: { Authorization: "Basic " + Buffer.from(`${process.env.ZOOM_CLIENT_ID}:${process.env.ZOOM_CLIENT_SECRET}`).toString("base64") },
    });
    if (!r.ok) throw new Error(`Zoom sign-in failed (${r.status})`);
    const j = await r.json();
    token = { value: j.access_token, until: Date.now() + (j.expires_in - 60) * 1000 };
  }
  const r = await fetch("https://api.zoom.us/v2" + path, {
    method, signal: AbortSignal.timeout(15000), body: body ? JSON.stringify(body) : undefined,
    headers: { Authorization: `Bearer ${token.value}`, "Content-Type": "application/json" },
  });
  const j = await r.json().catch(() => ({}));
  if (method === "DELETE" && r.status === 404) return {}; // already gone
  if (!r.ok) throw new Error(`Zoom: ${j.message ?? r.status}`);
  return j;
}

export async function createMeeting(topic: string, start: Date, duration: number): Promise<string> {
  const host = encodeURIComponent(process.env.ZOOM_HOST_EMAIL || "me");
  const m = await api(`/users/${host}/meetings`, {
    topic, type: 2, start_time: start.toISOString().slice(0, 19) + "Z", duration, timezone: "Asia/Colombo",
    // approval_type 0 = registration needed and approved at once, so only links we issue work
    settings: { approval_type: 0, allow_multiple_devices: false, registrants_confirmation_email: false, registrants_email_notification: false, waiting_room: false, join_before_host: false },
  });
  return String(m.id);
}

export const deleteMeeting = (id: string) => api(`/meetings/${id}`, undefined, "DELETE");

/** A join link that belongs to this one student. */
export async function registerStudent(meetingId: string, s: { id: number; name: string }): Promise<string> {
  const r = await api(`/meetings/${meetingId}/registrants`, {
    email: `student-${s.id}@students.example.com`, first_name: s.name.slice(0, 50), last_name: `(ID ${s.id})`,
  });
  if (!r.join_url) throw new Error("Zoom did not return a join link");
  return r.join_url;
}
