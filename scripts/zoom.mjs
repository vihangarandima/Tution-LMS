// npm run zoom:check   looks only, changes nothing
const { ZOOM_ACCOUNT_ID: accountId, ZOOM_CLIENT_ID: clientId, ZOOM_CLIENT_SECRET: clientSecret, ZOOM_HOST_EMAIL: hostEmail } = process.env;

async function main() {
  const missing = Object.entries({ ZOOM_ACCOUNT_ID: accountId, ZOOM_CLIENT_ID: clientId, ZOOM_CLIENT_SECRET: clientSecret }).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) throw new Error(`Fill these in .env.local first: ${missing.join(", ")}`);

  const auth = await fetch(`https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(accountId)}`, {
    method: "POST", signal: AbortSignal.timeout(15000),
    headers: { Authorization: "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString("base64") },
  });
  const tokenData = await auth.json().catch(() => ({}));
  if (!auth.ok) throw new Error(`Zoom sign-in failed (${auth.status}): ${tokenData.reason ?? tokenData.message ?? "Check ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, and ZOOM_CLIENT_SECRET."}`);

  const scopes = String(tokenData.scope ?? "");
  const host = hostEmail?.trim() || "me";
  const uRes = await fetch(`https://api.zoom.us/v2/users/${encodeURIComponent(host)}`, {
    signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  const user = await uRes.json().catch(() => ({}));
  if (!uRes.ok) throw new Error(`Could not read Zoom host "${host}" (${uRes.status}): ${user.message ?? "Check ZOOM_HOST_EMAIL and user:read:user scope."}`);

  const plan = user.type === 1 ? "Basic (Free)" : user.type === 2 ? "Licensed (Pro)" : user.type === 3 ? "On-Prem" : `Type ${user.type}`;
  console.log(`Host:   ${user.email ?? host} (${user.first_name ?? ""} ${user.last_name ?? ""})`.trim());
  console.log(`Plan:   ${plan}`);
  console.log(`Scopes: ${scopes || "(not returned)"}`);

  if (user.type === 1) {
    console.log("\nWarning: This Zoom account is Basic (Free). Upgrade to Zoom Pro so per-student registration links work.");
  } else {
    console.log("\nZoom Pro is ready.");
  }
}

main().catch((e) => { console.error(`\n${e.name === "TimeoutError" ? "Zoom did not answer. Try again." : e.message}`); process.exitCode = 1; });
