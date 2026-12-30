"use client";
import { Award, BookOpen, Library, FileText, GraduationCap, IndianRupee, Mail, NotebookPen, Puzzle, UserCheck } from "lucide-react";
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
  return (
    <nav aria-label="Main" className={`fixed inset-y-0 left-0 z-30 flex w-60 shrink-0 flex-col overflow-y-auto border-r border-hair bg-char p-3 transition-transform lg:static lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
      <button onClick={() => onView("home")} className="mb-3 px-2 py-2 text-left text-lg font-bold" aria-label="Back to calendar and dashboard">CampusAI</button>
      <MiniCalendar selected={selected} onSelect={s => { onSelect(s); onView("home"); }} />
      <hr className="my-3 border-hair" />
      <p className="px-2 pb-1 text-xs text-mute">Connected</p>
      <ul>
        {sources.map(s => { const I = icons[s.id]; return (
          <li key={s.id}>
            <button onClick={() => onSource(s)} className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-sm text-mute hover:bg-act hover:text-fg">
              <I size={16} /><span className="flex-1 text-left">{s.name}</span>
              {s.consent && <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-label="Active" />}
            </button>
          </li>); })}
      </ul>
      <hr className="my-3 border-hair" />
      <ul>
        {nav.map(({ v, label, Icon }) => (
          <li key={v}>
            <button onClick={() => onView(v)} className={`flex w-full items-center gap-3 rounded-md px-2 py-2 text-sm ${view === v ? "bg-act text-fg" : "text-mute hover:bg-act"}`}>
              <Icon size={16} />{label}
            </button>
          </li>
        ))}
      </ul>
      <button onClick={onLogout} className="mt-auto rounded-md px-2 py-2 text-left text-sm text-mute hover:bg-act hover:text-fg">Log out</button>
      <p className="px-2 pt-2 text-xs text-mute">Independent student tool • Session-synced</p>
    </nav>
  );
}
