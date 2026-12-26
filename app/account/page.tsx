import { ActionForm } from "@/components/ActionForm";
import { changePassword } from "@/app/actions";
import { requireUser } from "@/lib/auth";
import { showPhone } from "@/lib/phone";
export default async function Account() {
  const u = await requireUser();
  return <div className="narrow"><h1>My account</h1><p>{u.name}<br /><span className="hint">{showPhone(u.phone)}</span></p>
    <div className="card stack"><h2 className="flush">Change password</h2><ActionForm action={changePassword} submit="Change password">
      <label>Current password<input name="current" type="password" autoComplete="current-password" required /></label>
      <label>New password<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={200} required /></label>
      <label>New password again<input name="again" type="password" autoComplete="new-password" minLength={8} maxLength={200} required /></label>
    </ActionForm></div></div>;
}
