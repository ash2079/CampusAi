"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { addDays, Block, D, hhmm, MONTHS, NOW, StudentData, TODAY } from "@/lib/academicStore";

const H = 64, FIRST = 8, LAST = 20;
const label = (h: number) => (h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`);
const tone = {
  blue: "bg-[#1F3A5F]/60 border-[#5B87B8]",
  gray: "bg-[#2B2B2B]/70 border-[#6B6B6B]",
  coral: "bg-[#EB5757]/20 border-coral",
};

export default function WeekCalendar({ selected, onSelect, data }: { selected: string; onSelect: (s: string) => void; data: StudentData }) {
  const days = Array.from({ length: 5 }, (_, i) => addDays(selected, i));
  const scroller = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Block | null>(null);
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = Math.max(0, Math.floor(NOW) - 2 - FIRST) * H; }, []);
  const clock = `${Math.floor(NOW) % 12 || 12}:${String(Math.floor((NOW % 1) * 60)).padStart(2, "0")} ${NOW < 12 ? "AM" : "PM"}`;
  const gridBg = { backgroundImage: `repeating-linear-gradient(to bottom,#262626 0,#262626 1px,transparent 1px,transparent ${H}px)` };

  return (
    <section className="relative flex h-full flex-col">
      <header className="flex items-center justify-between px-6 pb-3 pt-4">
        <h1 className="text-xl font-semibold">{MONTHS[D(selected).getMonth()]}</h1>
        <div className="flex items-center gap-1 text-sm">
          <button aria-label="Previous week" onClick={() => onSelect(addDays(selected, -7))} className="rounded p-1.5 text-mute hover:bg-act"><ChevronLeft size={16} /></button>
          <button onClick={() => onSelect(TODAY)} className="rounded-md border border-hair px-3 py-1 hover:bg-act">Today</button>
          <button aria-label="Next week" onClick={() => onSelect(addDays(selected, 7))} className="rounded p-1.5 text-mute hover:bg-act"><ChevronRight size={16} /></button>
        </div>
      </header>
      <div className="grid grid-cols-[56px_repeat(5,1fr)] pb-2 text-center text-sm text-mute">
        <span />
        {days.map(d => {
          const dt = D(d);
          return (
            <span key={d} className={d === TODAY ? "text-fg" : ""}>
              {["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][dt.getDay()]}{" "}
              {d === TODAY ? <span className="ml-1 rounded-md bg-coral px-1.5 py-0.5 text-white">{dt.getDate()}</span> : dt.getDate()}
            </span>
          );
        })}
      </div>
      <div ref={scroller} className="flex-1 overflow-y-auto border-t border-hair">
        <div className="relative grid grid-cols-[56px_repeat(5,1fr)]" style={{ height: (LAST - FIRST) * H }}>
          <div className="relative text-right text-[11px] text-mute">
            {Array.from({ length: LAST - FIRST }, (_, i) => <span key={i} className="absolute right-2 -translate-y-1/2" style={{ top: i * H }}>{i ? label(FIRST + i) : ""}</span>)}
          </div>
          {days.map(d => (
            <div key={d} className="relative border-l border-hair" style={gridBg}>
              {data.blocksOn(d).map(b => (
                <button key={b.id} onClick={() => setOpen(b)}
                  className={`absolute inset-x-1 overflow-hidden rounded-md border-l-[3px] px-2 py-1 text-left text-[13px] leading-tight ${tone[b.tone]}`}
                  style={{ top: (b.start - FIRST) * H + 1, height: (b.end - b.start) * H - 3 }}>
                  <span className="block font-medium">{b.title}</span>
                  {b.sub && <span className="text-[11px] text-mute">{b.sub}</span>}
                </button>
              ))}
            </div>
          ))}
          {days.includes(TODAY) && (
            <>
              <div className="pointer-events-none absolute left-14 right-0 h-[1.5px] bg-coral" style={{ top: (NOW - FIRST) * H }} />
              <span className="pointer-events-none absolute left-1 -translate-y-1/2 rounded bg-coral px-1.5 text-[11px] font-medium text-white" style={{ top: (NOW - FIRST) * H }}>{clock}</span>
            </>
          )}
        </div>
      </div>
      {open && (
        <div className="absolute bottom-3 right-4 w-56 rounded-lg border border-hair bg-card p-3 text-sm">
          <button aria-label="Close" onClick={() => setOpen(null)} className="float-right text-mute"><X size={14} /></button>
          <p className="font-medium">{open.title}</p>
          <p className="text-mute">{hhmm(open.start)} to {hhmm(open.end)}{open.sub && `, ${open.sub}`}</p>
        </div>
      )}
    </section>
  );
}
