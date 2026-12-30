// Types, helpers, demo data, and the builder that turns stored records into dashboard data.
export const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
export const DAYS = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
export const D = (s: string) => new Date(s + "T00:00:00");
export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (s: string, n: number) => { const d = D(s); d.setDate(d.getDate() + n); return iso(d); };
export const longDate = (s: string) => { const d = D(s); return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`; };
export const hhmm = (h: number) => `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;
// Evaluated in the browser only (Workspace renders after mount), so these follow the user's clock.
export const TODAY = iso(new Date());
export const NOW = new Date().getHours() + new Date().getMinutes() / 60;


export type Tone = "blue" | "gray" | "coral";
export type View = "home" | "grades" | "courses" | "assignments" | "fees" | "attendance" | "mail";
export interface Block { id: string; date: string; start: number; end: number; title: string; sub: string; tone: Tone }
export interface Row { title: string; sub?: string; right: string; danger?: boolean }
export interface Source { id: string; name: string; consent: boolean; lastSynced: string; note: string }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface Rec { entity: string; ext_id: string; source: string; date: string | null; synced_at: number; data: Record<string, any> }
export interface StudentData {
  demo: boolean; syncedAt: number | null; blocksOn: (d: string) => Block[];
  dueSoon: Row[]; events: Row[]; sections: Record<Exclude<View, "home" | "mail">, Row[]>;

}

export const sources: Source[] = [
  { id: "ext", name: "CampusAI Extension", consent: false, lastSynced: "", note: "Portal data (fees, timetable, attendance, results) is read only while the extension is on and only from those pages." },
  { id: "classroom", name: "Google Classroom", consent: false, lastSynced: "Not connected", note: "Courses and assignments." },
  { id: "gmail", name: "Gmail", consent: false, lastSynced: "Not connected", note: "Mail from mitwpu.edu.in, last 14 days. Read only, never stored." },
  { id: "nblm", name: "NotebookLM", consent: false, lastSynced: "Not connected", note: "Study notebooks. Coming soon." },
  { id: "notepad", name: "Notepad", consent: false, lastSynced: "Not connected", note: "Personal notes. Coming soon." },
];

const empty = { grades: [], courses: [], assignments: [], fees: [], attendance: [] };
export const emptyData: StudentData = { demo: false, syncedAt: null, blocksOn: () => [], dueSoon: [], events: [], sections: empty };

// ---- demo data (explicit "sample data" mode only) ----
const dBlocks: Block[] = [
  { id: "b1", date: "2026-12-09", start: 9, end: 10, title: "Operating Systems", sub: "B-204", tone: "gray" },
  { id: "b2", date: "2026-12-09", start: 11, end: 13, title: "DBMS Lab", sub: "Lab 3", tone: "gray" },
  { id: "b3", date: "2026-12-09", start: 14, end: 15, title: "Computer Networks", sub: "A-101", tone: "blue" },
  { id: "b4", date: "2026-12-10", start: 13.5, end: 14.5, title: "OS Lecture", sub: "B-204", tone: "gray" },
  { id: "b5", date: "2026-12-11", start: 14, end: 15, title: "DBMS Lab 5 Due", sub: "", tone: "coral" },
];
export const demoData: StudentData = {
  demo: true, syncedAt: null, blocksOn: (d) => dBlocks.filter((b) => b.date === d),
  dueSoon: [{ title: "DBMS Lab 5: Normalization", sub: "DBMS", right: "Fri 11 Dec" }, { title: "OS Assignment 3", sub: "Operating Systems", right: "Sat 12 Dec" },
            { title: "CN Mini Quiz", sub: "Computer Networks", right: "Overdue, Tue 8 Dec", danger: true }],
  events: [{ title: "Cloud Security workshop", right: "15 Dec" }, { title: "Semester exam briefing", right: "18 Dec" }],
  sections: { grades: [{ title: "DBMS", sub: "Mid-sem", right: "34/40" }], courses: [{ title: "DBMS", sub: "A-101", right: "" }],
              assignments: [], fees: [{ title: "Tuition", sub: "Inst - 1", right: "Due 20 Dec", danger: true }], attendance: [{ title: "DBMS", sub: "TH", right: "88%" }] },
};

// ---- real data: stored records -> dashboard model ----
export function buildData(records: Rec[], batch: string): StudentData {
  if (!records.length) return emptyData;
  const by = (e: string) => records.filter((r) => r.entity === e).map((r) => r.data);
  const kind = (k: string) => records.filter((r) => r.data.kind === k).map((r) => r.data);
  const names: Record<string, string> = {};
  by("grades").forEach((g) => { const n = g.course_title || g.course_name; if (g.course_code && n) names[g.course_code] = n; });

  // Lab pills carry a batch letter (A/B/C); theory and "ALL" pills apply to everyone.
  const mine = (b: string) => { const l = (b || "").trim().split(/\s+/).pop() ?? ""; return !/^[A-C]$/i.test(l) || l.toUpperCase() === batch; };
  const toH = (s: string) => { const [h, m] = s.split(":").map(Number); return h + m / 60; };
  const tt = by("timetable").filter((t) => mine(t.batch));
  const blocksOn = (d: string): Block[] => tt.filter((t) => String(t.day).toLowerCase() === DAYS[D(d).getDay()].toLowerCase())
    .map((t, i) => ({ id: `${d}-${i}`, date: d, start: toH(t.start), end: toH(t.end), title: names[t.course_code] ?? t.course_code,
      sub: [t.type, t.room || t.faculty].filter(Boolean).join(" · "), tone: (t.type === "PR" ? "blue" : "gray") as Tone }));

  const owing = by("fees").filter((f) => f.outstanding > 0).sort((a, b) => String(a.period_end).localeCompare(String(b.period_end)));
  const dueRow = (f: typeof owing[number]): Row => {
    const over = f.period_end && f.period_end < TODAY;
    return { title: f.head, sub: f.installment, right: `${over ? "Overdue, " : ""}₹${f.outstanding}${f.period_end ? `, ${longDate(f.period_end)}` : ""}`, danger: !!over };
  };
  const sum = kind("semester_summary")[0];
  const courses = new Map<string, Row>();
  [...kind("semester_grade"), ...kind("semester_assessment")].forEach((g) =>
    courses.set(g.course_code, { title: g.course_title, sub: g.course_code, right: g.credits ? `${g.credits} credits` : "" }));
  return {
    demo: false, syncedAt: Math.max(...records.map((r) => r.synced_at)), blocksOn, dueSoon: owing.map(dueRow), events: [],
    sections: {
      grades: [
        ...(sum ? [{ title: "GPA / CGPA", sub: `${sum.credits_earned ?? "-"} credits earned`, right: `${sum.gpa ?? "-"} / ${sum.cgpa ?? "-"}` }] : []),
        ...kind("semester_grade").map((g) => ({ title: g.course_title, sub: `${g.course_code} · grade point ${g.grade_point ?? "-"}`, right: g.grade })),
        ...kind("semester_assessment").map((a) => ({ title: a.course_title, sub: `Internal ${a.internal ?? "-"}, External ${a.external ?? "-"}`, right: "" })),
        ...kind("internal_marks").map((m) => ({ title: m.course_name, sub: Object.entries(m.components as Record<string, string>).map(([k, v]) => `${k} ${v}`).join(", "), right: "" })),
      ],
      courses: [...courses.values()], assignments: [],
      fees: by("fees").map((f) => ({ title: f.head, sub: f.installment, right: f.outstanding > 0 ? `₹${f.outstanding} due${f.period_end ? " " + longDate(f.period_end) : ""}` : "Paid", danger: f.outstanding > 0 })),
      attendance: by("attendance").map((a) => ({ title: a.subject, sub: a.type, right: `${a.percent}%`, danger: a.percent < 75 })),
    },
  };
}

// Replies are built only from the data above. Nothing is invented.
export function answer(q: string, d: StudentData): string {
  const s = q.toLowerCase();
  const list = (t: string, rows: Row[]) => rows.length
    ? [t, ...rows.map((r) => `${r.title}${r.sub ? ` (${r.sub})` : ""}${r.right ? `: ${r.right}` : ""}`)].join("\n") : "Nothing found in your saved data.";
  if (/overdue|missing/.test(s)) return list("Overdue:", d.dueSoon.filter((r) => r.danger));
  if (/due|pending|submission|assignment/.test(s)) return list("Due soon:", d.dueSoon);
  if (/class|lab|timetable|today/.test(s)) {
    const b = d.blocksOn(TODAY);
    return b.length ? ["Today:", ...b.map((x) => `${hhmm(x.start)} ${x.title} (${x.sub})`)].join("\n") : "No classes today in your saved data.";
  }
  if (/event|workshop/.test(s)) return list("Upcoming events:", d.events);
  if (/grade|marks|score|gpa/.test(s)) return list("Grades:", d.sections.grades);
  if (/fee|tuition/.test(s)) return list("Fees:", d.sections.fees);
  if (/attendance/.test(s)) return list("Attendance:", d.sections.attendance);
  return "I can answer about classes, fees, attendance, grades and what is due.";
}

// ---- Google Classroom: fetched live, never stored ----
export interface Assignment { id: string; course: string; title: string; due: string | null; state: string; late: boolean; link: string | null; override: "done" | "pending" | null; hidden: boolean }
export interface Classroom { connected: boolean; assignments: Assignment[]; failed: string[] }

// the student's own choice wins over Classroom's state
export const isDone = (a: Assignment) => (a.override ? a.override === "done" : a.state === "TURNED_IN" || a.state === "RETURNED");
export const isOverdue = (a: Assignment) => !isDone(a) && !!a.due && Date.parse(a.due) < Date.now();
export const dueLabel = (a: Assignment) => (a.due ? `${longDate(a.due.slice(0, 10))}, ${a.due.slice(11, 16)}` : "No due date");

export function withAssignments(data: StudentData, list: Assignment[]): StudentData {
  const monthAgo = Date.now() - 30 * 864e5;
  const pending = list.filter((a) => !a.hidden && !isDone(a));
  const row = (a: Assignment): Row => ({ title: a.title, sub: a.course, right: isOverdue(a) ? `Overdue, ${dueLabel(a)}` : dueLabel(a), danger: isOverdue(a) });
  return {
    ...data,
    // only the last 30 days of overdue work, so old items do not bury upcoming ones
    dueSoon: [...pending.filter((a) => a.due && Date.parse(a.due) > monthAgo).map(row), ...data.dueSoon],
  };
}