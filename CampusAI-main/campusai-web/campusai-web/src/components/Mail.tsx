"use client";
import { useEffect, useState } from "react";
import { googleApi } from "@/lib/google";

interface Message { id: string; from: string; subject: string; time: number; snippet: string; unread: boolean; link: string }

const sender = (from: string) => from.replace(/<.*>/, "").replace(/"/g, "").trim() || from;
const when = (t: number) => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function Mail({ linked, onBack }: { linked: boolean; onBack: () => void }) {
  const [mails, setMails] = useState<Message[] | null>(null);
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);

  useEffect(() => {
    setMails(null); setError("");
    if (!linked) return;
    let stale = false;
    googleApi("/api/google/gmail/messages")
      .then((r) => { if (!stale) setMails(r.messages); })
      .catch((e) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [linked, tries]);

  const note = !linked ? "Connect Gmail to see college mail." : error || (!mails ? "Loading from Gmail..." : mails.length ? "" : "No mail from mitwpu.edu.in in the last 14 days.");
  return (
    <div className="p-6">
      <button onClick={onBack} className="mb-2 text-sm text-mute hover:text-fg">Back to calendar</button>
      <div className="mb-3 flex items-center gap-4">
        <h2 className="text-xl font-semibold">College mail</h2>
        {linked && <button onClick={() => setTries((n) => n + 1)} className="text-sm text-mute underline hover:text-fg">Refresh</button>}
      </div>
      {note && <p className="text-sm text-mute">{note}</p>}
      {!!mails?.length && (
        <ul className="divide-y divide-hair rounded-lg border border-[#282828] bg-card px-4">
          {mails.map((m) => (
            <li key={m.id} className="py-3 text-sm">
              <a href={m.link} target="_blank" rel="noreferrer" className="block hover:underline">
                <span className="flex justify-between gap-4">
                  <span className={m.unread ? "font-semibold" : ""}>{m.subject}</span>
                  <span className="shrink-0 text-xs text-mute">{when(m.time)}</span>
                </span>
                <span className="block text-xs text-mute">{sender(m.from)}</span>
                <span className="mt-1 line-clamp-2 text-mute">{m.snippet}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}