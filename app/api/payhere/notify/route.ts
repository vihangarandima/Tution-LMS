import { verifyNotify } from "@/lib/payhere";
import { applyPayhere } from "@/lib/payments";
export async function POST(req: Request) {
  const f = Object.fromEntries([...(await req.formData())].map(([k, v]) => [k, String(v)]));
  if (!verifyNotify(f)) return new Response("Bad signature", { status: 403 });
  await applyPayhere(f);
  return new Response("OK");
}
