import { q } from "@/lib/db";
// For the hosting company: 200 only when the database answers too
export async function GET() {
  try { await q("SELECT 1"); return new Response("OK", { headers: { "Cache-Control": "no-store" } }); }
  catch (e) { console.error("health", e); return new Response("Database unavailable", { status: 503 }); }
}
