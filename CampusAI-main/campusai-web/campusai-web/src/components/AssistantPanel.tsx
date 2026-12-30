"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { ask } from "@/lib/api";
import { StudentData } from "@/lib/academicStore";

type Msg = { from: "user" | "bot"; text: string };

export default function AssistantPanel({ open, onClose, pending, onPendingDone, data }: {
  data: StudentData; open: boolean; onClose: () => void; pending: string | null; onPendingDone: () => void;
}) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [width, setWidth] = useState(340);
  const end = useRef<HTMLDivElement>(null);

  async function send(text: string) {
    const q = text.trim();
    if (!q) return;
    setInput("");
    setMsgs(m => [...m, { from: "user", text: q }]);
    const reply = await ask(q, data, localStorage.getItem("cai_token") ?? undefined);
    setMsgs(m => [...m, { from: "bot", text: reply }]);
  }
  useEffect(() => { if (pending) { send(pending); onPendingDone(); } }, [pending]); // eslint-disable-line
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);

  return (
    <aside aria-label="Assistant" style={{ width }}
  className={`fixed inset-y-0 right-0 z-30 flex max-w-full flex-col border-l border-hair bg-char transition-transform lg:relative lg:translate-x-0 ${open ? "translate-x-0" : "translate-x-full lg:hidden"}`}>
      <div role="separator" aria-orientation="vertical" aria-label="Resize assistant"
        onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (e.buttons === 1) setWidth(Math.min(600, Math.max(260, window.innerWidth - e.clientX))); }}
        className="absolute inset-y-0 left-0 hidden w-1.5 cursor-col-resize touch-none bg-act hover:bg-mute lg:block" />
      <header className="flex items-center justify-between border-b border-hair px-5 py-3.5">
        <span className="font-semibold">Assistant</span>
        <button aria-label="Close assistant" onClick={onClose} className="text-mute hover:text-fg"><X size={16} /></button>
      </header>
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
        <p className="text-mute">Ask about assignments, classes or events.</p>
        {msgs.map((m, i) => m.from === "user"
          ? <div key={i} className="ml-auto w-fit max-w-[90%] rounded-2xl bg-act px-4 py-2">{m.text}</div>
          : <p key={i} className="whitespace-pre-line">{m.text}</p>)}
        <div ref={end} />
      </div>
      <form onSubmit={e => { e.preventDefault(); send(input); }} className="p-4">
        <div className="flex items-center gap-2 rounded-xl border border-[#333] bg-[#242424] p-1.5 pl-3">
          <input value={input} onChange={e => setInput(e.target.value)} placeholder="Ask" aria-label="Ask a question" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-mute" />
          <button className="rounded-lg bg-fg px-3.5 py-1.5 text-sm font-medium text-obs">Send</button>
        </div>
      </form>
    </aside>
  );
}
