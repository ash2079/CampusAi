import { answer, StudentData } from "@/lib/academicStore";
const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";
export const USE_BACKEND = false; // flip when the backend answers from the user's stored records

async function post<T>(path: string, body: unknown, token?: string): Promise<T> {
  const res = await fetch(BASE + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.json() as Promise<T>;
}
export const chat = (message: string, token?: string) => post<{ reply: string }>("/api/chat", { message }, token);

export async function ask(message: string, data: StudentData, token?: string): Promise<string> {
  if (!USE_BACKEND) return answer(message, data);
  try { return (await chat(message, token)).reply; } catch { return "Could not reach the CampusAI server."; }
}
