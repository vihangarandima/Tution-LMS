import Link from "next/link";
import { Welcome } from "@/components/Welcome";
import { ActionForm } from "@/components/ActionForm";
import { login } from "../actions";
export default function Login() {
  return <Welcome><h1>Log in</h1><div className="card">
    <ActionForm action={login} submit="Log in">
      <label>Mobile number<input name="phone" type="tel" autoComplete="username" required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
    </ActionForm></div>
    <p>New student? <Link href="/register">Create an account</Link></p>
    <p className="hint">Your account works on one device at a time. Logging in here logs out your other device.</p>
  </Welcome>;
}
