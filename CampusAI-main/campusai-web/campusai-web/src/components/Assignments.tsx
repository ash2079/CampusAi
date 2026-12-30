"use client";
import { useState } from "react";
import { Assignment, dueLabel, isDone, isOverdue } from "@/lib/academicStore";

type Tab = "Not completed" | "Completed" | "Removed";
export type Change = Partial<Pick<Assignment, "override" | "hidden">>;

const inTab = (a: Assignment, tab: Tab) => (tab === "Removed" ? a.hidden : !a.hidden && isDone(a) === (tab === "Completed"));

export default function Assignments({ list, note, onChange, onBack }: {
  list: Assignment[]; note: string; onChange: (a: Assignment, change: Change) => void; onBack: () => void;
}) {
  const [tab, setTab] = useState<Tab>("Not completed");
  const shown = list.filter((a) => inTab(a, tab));
  if (tab === "Completed") shown.reverse();   // list arrives oldest due first; show recent work first
  const classes = new Map<string, Assignment[]>();   // keyed by course id: two classes can share a name
  shown.forEach((a) => { const k = a.id.split(":")[0]; classes.set(k, [...(classes.get(k) ?? []), a]); });
  const groups = [...classes.entries()].sort((x, y) => x[1][0].course.localeCompare(y[1][0].course));

  return (
    <div className="p-6">
      <button onClick={onBack} className="mb-2 text-sm text-mute hover:text-fg">Back to calendar</button>
      <h2 className="mb-3 text-xl font-semibold">Assignments</h2>
      <div className="mb-4 flex flex-wrap gap-2">
        {(["Not completed", "Completed", "Removed"] as Tab[]).map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}
            className={`rounded-full border border-[#303030] px-4 py-1.5 text-sm ${tab === t ? "bg-act text-fg" : "text-mute"}`}>
            {t} ({list.filter((a) => inTab(a, t)).length})
          </button>
        ))}
      </div>
      {note && <p className="mb-3 text-sm text-coral">{note}</p>}
      {!note && !shown.length && <p className="text-sm text-mute">Nothing here.</p>}
      <div className="space-y-3">
        {groups.map(([id, items]) => (
          <details key={id} open className="rounded-lg border border-[#282828] bg-card">
            <summary className="cursor-pointer px-4 py-3 font-semibold">{items[0].course} ({items.length})</summary>
            <ul className="divide-y divide-hair border-t border-[#282828] px-4">
              {items.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                  <span className="min-w-0 flex-1">
                    {a.link ? <a href={a.link} target="_blank" rel="noreferrer" className="hover:underline">{a.title}</a> : a.title}
                    <span className={`block text-xs ${isOverdue(a) ? "text-coral" : "text-mute"}`}>{isOverdue(a) ? "Overdue, " : ""}{dueLabel(a)}</span>
                  </span>
                  {!a.hidden && (
                    <select aria-label={`Status of ${a.title}`} value={a.override ?? "auto"} className="rounded bg-act px-2 py-1 text-fg"
                      onChange={(e) => onChange(a, { override: e.target.value === "auto" ? null : (e.target.value as "done" | "pending") })}>
                      <option value="auto">Auto</option>
                      <option value="done">Submitted</option>
                      <option value="pending">Not completed</option>
                    </select>
                  )}
                  <button onClick={() => onChange(a, { hidden: !a.hidden })} className="text-mute underline hover:text-fg">{a.hidden ? "Restore" : "Remove"}</button>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </div>
  );
}