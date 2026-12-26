import Link from "next/link";
import { Welcome } from "@/components/Welcome";
import { ActionForm } from "@/components/ActionForm";
import { register } from "../actions";
export default function Register() {
  return <Welcome><h1>Create your account</h1><div className="card">
    <ActionForm action={register} submit="Create account">
      <label>Full name<input name="name" autoComplete="name" required maxLength={80} /></label>
      <label>Mobile number<input name="phone" type="tel" autoComplete="username" placeholder="0771234567" required /></label>
      <label>Password<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
      <label className="check"><input type="checkbox" name="wa" /> Send me class news and fee reminders on WhatsApp</label>
    </ActionForm></div>
    <p>Already have an account? <Link href="/login">Log in</Link></p>
  </Welcome>;
}
