"use client";
import { useState } from "react";
import { Award, BookOpen, CalendarDays, Library, FileText, GraduationCap, IndianRupee, LogOut, Mail, NotebookPen, PanelLeft, Puzzle, UserCheck } from "lucide-react";
import MiniCalendar from "./MiniCalendar";
import { Source, View } from "@/lib/academicStore";

const icons: Record<string, React.ElementType> = { ext: Puzzle, classroom: GraduationCap, gmail: Mail, nblm: BookOpen, notepad: NotebookPen };
const nav: { v: View; label: string; Icon: React.ElementType }[] = [
  { v: "grades", label: "Grades", Icon: Award }, { v: "courses", label: "Courses", Icon: Library },
  { v: "assignments", label: "Assignments", Icon: FileText }, { v: "fees", label: "Fees", Icon: IndianRupee },
  { v: "attendance", label: "Attendance", Icon: UserCheck },
  { v: "mail", label: "Mail", Icon: Mail },
];

export default function Sidebar({ open, selected, onSelect, view, onView, sources, onSource, onLogout }: {
  open: boolean; selected: string; onSelect: (s: string) => void; view: View; onView: (v: View) => void;
  sources: Source[]; onSource: (s: Source) => void; onLogout: () => void;
}) {
  const [mini, setMini] = useState(() => localStorage.getItem("cai_sidebar") === "mini");
  const toggle = () => { setMini(!mini); localStorage.setItem("cai_sidebar", mini ? "full" : "mini"); };
  const hide = mini ? "lg:hidden" : "";                 // text is hidden only on wide screens
  const row = `relative flex w-full items-center gap-3 rounded-md px-2 py-2 text-sm ${mini ? "lg:justify-center" : ""}`;

  return (
    <nav aria-label="Main" className={`fixed inset-y-0 left-0 z-30 flex w-60 shrink-0 flex-col overflow-y-auto overflow-x-hidden border-r border-hair bg-char p-3 transition-all lg:static lg:translate-x-0 ${mini ? "lg:w-16" : ""} ${open ? "translate-x-0" : "-translate-x-full"}`}>
      <div className={`mb-3 flex items-center justify-between ${mini ? "lg:justify-center" : ""}`}>
        <button onClick={() => onView("home")} className={`px-2 py-2 text-lg font-bold ${hide}`} aria-label="Back to calendar and dashboard">CampusAI</button>
        <button onClick={toggle} title={mini ? "Open sidebar" : "Close sidebar"} aria-label="Toggle sidebar" className="hidden rounded-md p-2 text-mute hover:bg-act hover:text-fg lg:block"><PanelLeft size={18} /></button>
      </div>
      <div className={hide}><MiniCalendar selected={selected} onSelect={s => { onSelect(s); onView("home"); }} /></div>
      {mini && <button onClick={() => onView("home")} title="Calendar" aria-label="Calendar" className={`hidden text-mute hover:bg-act hover:text-fg lg:flex ${row}`}><CalendarDays size={16} /></button>}
      <hr className="my-3 border-hair" />
      <p className={`px-2 pb-1 text-xs text-mute ${hide}`}>Connected</p>
      <ul>
        {sources.map(s => { const I = icons[s.id]; return (
          <li key={s.id}>
            <button onClick={() => onSource(s)} title={s.name} className={`${row} text-mute hover:bg-act hover:text-fg`}>
              <I size={16} className="shrink-0" /><span className={`flex-1 text-left ${hide}`}>{s.name}</span>
              {s.consent && <span className={`h-1.5 w-1.5 rounded-full bg-ok ${mini ? "lg:absolute lg:right-1 lg:top-1" : ""}`} aria-label="Active" />}
            </button>
          </li>); })}
      </ul>
      <hr className="my-3 border-hair" />
      <ul>
        {nav.map(({ v, label, Icon }) => (
          <li key={v}>
            <button onClick={() => onView(v)} title={label} className={`${row} ${view === v ? "bg-act text-fg" : "text-mute hover:bg-act"}`}>
              <Icon size={16} className="shrink-0" /><span className={hide}>{label}</span>
            </button>
          </li>
        ))}
      </ul>
      <button onClick={onLogout} title="Log out" className={`${row} mt-auto text-mute hover:bg-act hover:text-fg`}>
        <LogOut size={16} className="shrink-0" /><span className={hide}>Log out</span>
      </button>
      <p className={`px-2 pt-2 text-xs text-mute ${hide}`}>Independent student tool • Session-synced</p>
    </nav>
  );
}