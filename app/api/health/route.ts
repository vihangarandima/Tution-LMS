import { q } from "@/lib/db";
let ready = false;
// For the hosting company: 200 once the database has answered. It is asked only until then, so that
// a check every few seconds does not keep a free database awake and use up its monthly hours.
export async function GET() {
  try { if (!ready) { await q("SELECT 1"); ready = true; } return new Response("OK", { headers: { "Cache-Control": "no-store" } }); }
  catch (e) { console.error("health", e); return new Response("Database unavailable", { status: 503 }); }
}
