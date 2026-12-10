"use client";
import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { D, iso, MONTHS } from "@/lib/academicStore";

export default function MiniCalendar({ selected, onSelect }: { selected: string; onSelect: (s: string) => void }) {
  const sel = D(selected);
  const [m, setM] = useState(new Date(sel.getFullYear(), sel.getMonth(), 1));
  const first = new Date(m); first.setDate(1 - m.getDay());
  const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(first); d.setDate(first.getDate() + i); return d; });
  const ws = new Date(sel); ws.setDate(sel.getDate() - sel.getDay());
  const inWeek = (d: Date) => { const n = Math.round((d.getTime() - ws.getTime()) / 864e5); return n >= 0 && n < 7; };
  const shift = (n: number) => setM(new Date(m.getFullYear(), m.getMonth() + n, 1));

  return (
    <div className="px-1 text-[13px]">
      <div className="mb-2 flex items-center justify-between px-2">
        <span className="font-medium">{MONTHS[m.getMonth()]} {m.getFullYear()}</span>
        <span className="flex text-mute">
          <button aria-label="Previous month" onClick={() => shift(-1)} className="p-1 hover:text-fg"><ChevronUp size={16} /></button>
          <button aria-label="Next month" onClick={() => shift(1)} className="p-1 hover:text-fg"><ChevronDown size={16} /></button>
        </span>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] text-mute">{["Su","Mo","Tu","We","Th","Fr","Sa"].map(d => <span key={d} className="py-1">{d}</span>)}</div>
      {Array.from({ length: 6 }, (_, r) => cells.slice(r * 7, r * 7 + 7)).map((row, r) => (
        <div key={r} className={`grid grid-cols-7 rounded-md ${row.some(inWeek) ? "bg-act" : ""}`}>
          {row.map(d => {
            const s = iso(d), isSel = s === selected;
            return (
              <button key={s} onClick={() => onSelect(s)}
                className={`m-px rounded-md py-1.5 text-center font-medium ${isSel ? "bg-coral text-white" : d.getMonth() !== m.getMonth() ? "text-[#555]" : "text-fg hover:bg-act"}`}>
                {d.getDate()}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
