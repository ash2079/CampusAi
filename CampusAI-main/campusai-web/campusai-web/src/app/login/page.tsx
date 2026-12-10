"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { login, signup } from "@/lib/auth";

export default function Login() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      if (mode === "signup") await signup(f.name, f.email, f.password); else await login(f.email, f.password);
      router.push(localStorage.getItem("cai_consent") ? "/" : "/consent");
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }

  const field = "w-full rounded-md border border-neutral-300 bg-white px-3 py-2";
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <main className="grid min-h-screen md:grid-cols-2">
      <section className="hidden flex-col justify-between bg-ink p-12 text-white md:flex">
        <span className="text-lg font-semibold">CampusAI</span>
        <p className="max-w-md text-3xl font-semibold leading-snug">What do I owe, and by when? Just ask.</p>
        <p className="text-sm text-white/60">Not an official university service.</p>
      </section>
      <section className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4">
          <div className="flex gap-4 border-b border-neutral-200">
            {(["login", "signup"] as const).map(m => (
              <button type="button" key={m} onClick={() => { setMode(m); setErr(""); }}
                className={`-mb-px border-b-2 pb-2 text-sm font-medium ${mode === m ? "border-accent text-ink" : "border-transparent text-neutral-500"}`}>
                {m === "login" ? "Log in" : "Create account"}
              </button>
            ))}
          </div>
          {mode === "signup" && <input required placeholder="Full name" className={field} value={f.name} onChange={set("name")} />}
          <input required type="email" placeholder="Email" className={field} value={f.email} onChange={set("email")} />
          <input required type="password" minLength={8} placeholder="Password (8+ characters)" className={field} value={f.password} onChange={set("password")} />
          {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
          <button disabled={busy} className="w-full rounded-md bg-accent py-2 font-medium text-white disabled:opacity-60">
            {mode === "login" ? "Log in" : "Create account"}
          </button>
          <p className="text-xs text-neutral-500">Never enter your college portal password here. CampusAI reads the portal only through your own browser session.</p>
        </form>
      </section>
    </main>
  );
}
