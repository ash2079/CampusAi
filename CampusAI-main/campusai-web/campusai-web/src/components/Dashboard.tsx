import { hhmm, longDate, Row, StudentData, TODAY } from "@/lib/academicStore";

const Card = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="rounded-lg border border-[#282828] bg-card">
    <h2 className="border-b border-[#282828] px-4 py-3 font-semibold">{title}</h2>
    <ul className="divide-y divide-hair px-4">{children}</ul>
  </section>
);
const None = ({ text }: { text: string }) => <li className="py-3 text-sm text-mute">{text}</li>;

export const RowItem = ({ r }: { r: Row }) => (
  <li className="flex items-center justify-between gap-4 py-2.5 text-sm">
    <span>{r.title}{r.sub && <span className="block text-xs text-mute">{r.sub}</span>}</span>
    <span className={`shrink-0 ${r.danger ? "text-coral" : "text-mute"}`}>{r.right}</span>
  </li>
);

export default function Dashboard({ date, data, onAsk }: { date: string; data: StudentData; onAsk: (q: string) => void }) {
  const classes = data.blocksOn(date);
  return (
    <div className="p-6">
      <h2 className="text-xl font-semibold">{longDate(date)}</h2>
      <div className="mb-5 mt-3 flex flex-wrap gap-2">
        {["What is due soon?", "Do I have classes today?"].map((q) => (
          <button key={q} onClick={() => onAsk(q)} className="rounded-full border border-[#303030] bg-pill px-4 py-1.5 text-sm text-[#E5E5E5] hover:bg-act">{q}</button>
        ))}
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Card title="Due soon">
          {data.dueSoon.length ? data.dueSoon.map((r) => <RowItem key={r.title + r.sub} r={r} />) : <None text="Nothing due." />}
        </Card>
        <Card title={date === TODAY ? "Today" : "Classes"}>
          {classes.length === 0 && <None text="No classes on this day." />}
          {classes.map((b) => (
            <li key={b.id} className="flex gap-4 py-2.5 text-sm">
              <span className="w-12 font-medium">{hhmm(b.start)}</span>
              <span>{b.title}{b.sub && <span className="block text-xs text-mute">{b.sub}</span>}</span>
            </li>
          ))}
        </Card>
        {data.events.length > 0 && (
          <Card title="Upcoming events">{data.events.map((e) => <li key={e.title} className="flex gap-4 py-2.5 text-sm"><span className="w-14 font-medium">{e.right}</span>{e.title}</li>)}</Card>
        )}
      </div>
    </div>
  );
}
