import type { Rec } from "@/lib/academicStore";
const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";
const EXT_ID = process.env.NEXT_PUBLIC_EXTENSION_ID ?? "";
const KEY = "cai_token";

export const getToken = () => (typeof window === "undefined" ? null : localStorage.getItem(KEY));
export const logout = () => localStorage.removeItem(KEY);

async function call<T>(path: string, method: string, body?: unknown, auth = false): Promise<T> {
  const token = getToken();
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(auth && token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && auth) logout();
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}

type AuthResult = { token: string; user: { email: string; name: string } };
async function authed(path: string, body: unknown) {
  const r = await call<AuthResult>(path, "POST", body);
  localStorage.setItem(KEY, r.token);
  return r.user;
}
export const login = (email: string, password: string) => authed("/api/auth/login", { email, password });
export const signup = (name: string, email: string, password: string) => authed("/api/auth/signup", { name, email, password });

// ---- extension pairing ----
export type ExtStatus = "no-extension" | "unpaired" | "paired";

function sendExt<T>(msg: unknown): Promise<T | null> {
  return new Promise(resolve => {
    const c = (globalThis as any).chrome; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!EXT_ID || !c?.runtime?.sendMessage) return resolve(null);
    try { c.runtime.sendMessage(EXT_ID, msg, (r: T) => resolve(c.runtime.lastError ? null : r)); } catch { resolve(null); }
  });
}
export async function extStatus(): Promise<ExtStatus> {
  const r = await sendExt<{ paired: boolean }>({ type: "PING" });
  return !r ? "no-extension" : r.paired ? "paired" : "unpaired";
}
export async function pairExtension() {
  const { token } = await call<{ token: string }>("/api/auth/pair", "POST", undefined, true);
  const r = await sendExt<{ success: boolean }>({ type: "PAIR", token });
  if (!r?.success) throw new Error("The extension did not accept the pairing.");
}
export async function unpairExtension() {
  await sendExt({ type: "UNPAIR" });                       // extension purges sessions first
  await call("/api/auth/pair", "DELETE", undefined, true); // then the server revokes the token
}

// ---- consents and stored records ----
export const getConsents = () => call<Record<string, boolean>>("/api/consents", "GET", undefined, true);
export const setConsent = (feature: string, granted: boolean) => call<Record<string, boolean>>(`/api/consents/${feature}`, "PUT", { granted }, true);
export const fetchRecords = () => call<{ records: Rec[] }>("/api/records", "GET", undefined, true);
export const deleteRecords = () => call<{ deleted: number }>("/api/records", "DELETE", undefined, true);
