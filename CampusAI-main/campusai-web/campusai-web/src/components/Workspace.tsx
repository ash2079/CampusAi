"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Menu, PanelRightOpen } from "lucide-react";
import Sidebar from "./Sidebar";
import WeekCalendar from "./WeekCalendar";
import Dashboard, { RowItem } from "./Dashboard";
import AssistantPanel from "./AssistantPanel";
import Assignments, { Change } from "./Assignments";
import Mail from "./Mail";
import IntegrationModal from "./IntegrationModal";
import ExtensionPairing from "./ExtensionPairing";
import { fetchRecords, getToken, logout } from "@/lib/auth";
import { connectGoogle, googleApi } from "@/lib/google";
import { buildData, demoData, Rec, Source, sources as initial, TODAY, View, Classroom, withAssignments, Assignment } from "@/lib/academicStore";

type Status = "loading" | "ready" | "empty" | "error" | "demo";
const ago = (t: number) => {
  const m = Math.max(0, Math.round((Date.now() / 1000 - t) / 60));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

export default function Workspace() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [date, setDate] = useState(TODAY);
  const [view, setView] = useState<View>("home");
  const [sources, setSources] = useState(initial);
  const [modal, setModal] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [chat, setChat] = useState(true);
  const [pending, setPending] = useState<string | null>(null);
  const [ratio, setRatio] = useState(0.55);
  const [recs, setRecs] = useState<Rec[]>([]);
  const [status, setStatus] = useState<Status>("loading");
  const [batch, setBatch] = useState("A");
  const col = useRef<HTMLDivElement>(null);
  const [classroom, setClassroom] = useState<Classroom | null>(null);
  const [classroomError, setClassroomError] = useState("");
  const linked = sources.some((s) => s.id === "classroom" && s.consent);

  useEffect(() => {
    setClassroom(null); setClassroomError("");
    if (!linked) return;
    let stale = false;
    googleApi("/api/google/classroom/assignments")
      .then((r) => { if (!stale) setClassroom(r); })
      .catch((e) => { if (!stale) setClassroomError(e.message); });
    return () => { stale = true; };
  }, [linked]);

  const load = useCallback(async () => {
    setStatus("loading");
    try { const { records } = await fetchRecords(); setRecs(records); setStatus(records.length ? "ready" : "empty"); }
    catch { if (!getToken()) router.replace("/login"); else setStatus("error"); }
  }, [router]);

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    setBatch(localStorage.getItem("cai_batch") ?? "A");
    setMounted(true);
    load();
  }, [load, router]);
    useEffect(() => {
    if (!mounted) return;
    googleApi("/api/google/status")
      .then(({ connected }) => setSources((ss) => ss.map((s) =>
        s.id === "gmail" || s.id === "classroom" ? { ...s, consent: connected.includes(s.id) } : s)))
      .catch((e) => console.error(e));
  }, [mounted]);

  const data = useMemo(() => (status === "demo" ? demoData : withAssignments(buildData(recs, batch), classroom?.assignments ?? [])), [status, recs, batch, classroom]);
  const classroomNote = !linked ? "Connect Google Classroom to see assignments."
    : classroomError || (!classroom ? "Loading from Classroom..." : classroom.failed.length ? `Could not load: ${classroom.failed.join(", ")}` : "");
    async function changeAssignment(a: Assignment, change: Change) {
    const put = (next: Assignment) => setClassroom((c) => c && { ...c, assignments: c.assignments.map((x) => (x.id === next.id ? next : x)) });
    const next = { ...a, ...change };
    put(next);   // update the screen first, undo if the save fails
    try {
      await googleApi("/api/google/classroom/overrides", "PUT", { id: next.id, status: next.override, hidden: next.hidden });
    } catch (e) {
      put(a);
      alert(`Could not save: ${(e as Error).message}`);
    }
  }
  const drag = (e: React.PointerEvent) => {
    if (e.buttons !== 1 || !col.current) return;
    const r = col.current.getBoundingClientRect();
    setRatio(Math.min(0.8, Math.max(0.2, (e.clientY - r.top) / r.height)));
  };
  const ask = (q: string) => { setChat(true); setPending(q); };
  const active = sources.find((s) => s.id === modal);
    async function toggleSource(id: string) {
    const flip = () => setSources((ss) => ss.map((s) => (s.id === id ? { ...s, consent: !s.consent } : s)));
    if (id !== "gmail" && id !== "classroom") return flip();
    try {
      if (sources.find((s) => s.id === id)?.consent) {
        await googleApi(`/api/google/${id}`, "DELETE");
        flip();
      } else {
        await connectGoogle(id);   // sends you to Google's sign-in page
      }
    } catch (e) {
      alert((e as Error).message);
    }
  }
  if (!mounted) return null;   // the page depends on the browser's clock and token

  const link = "underline hover:text-fg";
  return (
    <div className="fixed inset-0 flex bg-obs text-fg">
      {menu && <div className="fixed inset-0 z-20 bg-black/50 lg:hidden" onClick={() => setMenu(false)} />}
      <Sidebar open={menu} selected={date} onSelect={(d) => { setDate(d); setMenu(false); }} view={view}
        onView={(v) => { setView(v); setMenu(false); }} sources={sources} onSource={(s: Source) => setModal(s.id)}
        onLogout={() => { logout(); router.replace("/login"); }} />

      <div ref={col} className={`flex min-w-0 flex-1 flex-col ${chat ? "" : "[&_section>header]:pr-16"}`}>
        <div className="flex items-center gap-3 border-b border-hair px-4 py-2 lg:hidden">
          <button aria-label="Open menu" onClick={() => setMenu(true)}><Menu size={18} /></button>
          <span className="font-semibold">CampusAI</span>
        </div>
        <div style={{ height: `${ratio * 100}%` }} className="min-h-0"><WeekCalendar selected={date} onSelect={setDate} data={data} /></div>
        <div role="separator" aria-orientation="horizontal" aria-label="Resize calendar and dashboard" onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={drag}
         className="group relative z-10 flex h-3 shrink-0 cursor-row-resize touch-none items-center justify-center border-y border-hair bg-card hover:bg-act">
         <div className="h-1 w-12 rounded-full bg-mute group-hover:bg-fg" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="flex flex-wrap items-center gap-x-3 border-b border-hair px-6 py-2 text-xs text-mute">
            <label>Lab batch{" "}
             <select value={batch} onChange={(e) => { setBatch(e.target.value); localStorage.setItem("cai_batch", e.target.value); }} className="rounded bg-act px-1 py-0.5 text-fg">
                {["A", "B", "C"].map((b) => <option key={b}>{b}</option>)}
             </select>
            </label>
            <div className="ml-auto">
                {status === "loading" && "Loading your saved data..."}
                {status === "ready" && `Last synced ${data.syncedAt ? ago(data.syncedAt) : "never"}`}
                {status === "empty" && <span>No saved data yet. Turn on &quot;Keep my portal data&quot; in the CampusAI Extension settings, then open your portal pages with the extension on. <button className={link} onClick={() => setStatus("demo")}>View sample data</button></span>}
                {status === "error" && <span>Could not load your data. <button className={link} onClick={load}>Retry</button></span>}
                {status === "demo" && <span>Showing sample data. <button className={link} onClick={load}>Back to my data</button></span>}
            </div>
          </div>
          {view !== "assignments" && linked && (classroomError || !!classroom?.failed.length) && <p className="border-b border-hair px-6 py-2 text-xs text-coral">{classroomNote}</p>}
          {view === "home" ? <Dashboard date={date} data={data} onAsk={ask} /> : view === "assignments" ? <Assignments list={classroom?.assignments ?? []} note={classroomNote} onChange={changeAssignment} onBack={() => setView("home")} /> : view === "mail" ? <Mail linked={sources.some((s) => s.id === "gmail" && s.consent)} onBack={() => setView("home")} /> : (
            <div className="p-6">
              <button onClick={() => setView("home")} className="mb-2 text-sm text-mute hover:text-fg">Back to calendar</button>
              <h2 className="mb-3 text-xl font-semibold capitalize">{view}</h2>
              <ul className="divide-y divide-hair rounded-lg border border-[#282828] bg-card px-4">
                  {data.sections[view].length ? data.sections[view].map((r, i) => <RowItem key={`${i}-${r.title}`} r={r} />)
                : <li className="py-3 text-sm text-mute">Nothing saved yet. Open this page in the portal with the extension on.</li>}
              </ul>
            </div>
          )}
        </div>
      </div>

      <AssistantPanel open={chat} onClose={() => setChat(false)} pending={pending} onPendingDone={() => setPending(null)} data={data} />
      {!chat && <button aria-label="Open assistant" onClick={() => setChat(true)} className="fixed right-3 top-3 z-20 rounded-md border border-hair bg-char p-2 text-mute hover:text-fg"><PanelRightOpen size={16} /></button>}
      {active && (
        <IntegrationModal source={active} onClose={() => setModal(null)}
          onToggle={toggleSource}>
          {active.id === "ext" && <ExtensionPairing onData={load} onChange={(p) => setSources((ss) => ss.map((s) => (s.id === "ext" ? { ...s, consent: p } : s)))} />}
        </IntegrationModal>
      )}
    </div>
  );
}
