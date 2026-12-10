"use client";
import { useEffect, useState } from "react";
import { deleteRecords, ExtStatus, extStatus, getConsents, pairExtension, setConsent, unpairExtension } from "@/lib/auth";

export default function ExtensionPairing({ onChange, onData }: { onChange: (paired: boolean) => void; onData: () => void }) {
  const [st, setSt] = useState<ExtStatus | "loading">("loading");
  const [persist, setPersist] = useState(false);
  const [err, setErr] = useState("");
  const refresh = async () => { const s = await extStatus(); setSt(s); onChange(s === "paired"); };
  useEffect(() => { refresh(); getConsents().then((c) => setPersist(!!c.persist_portal_data)).catch(() => {}); }, []); // eslint-disable-line
  async function act(fn: () => Promise<void>) { setErr(""); try { await fn(); } catch (e) { setErr((e as Error).message); } await refresh(); }
  const btn = "rounded-md bg-fg px-3 py-1.5 text-sm font-medium text-obs";

  return (
    <div className="space-y-3 text-sm">
      {st === "loading" && <p className="text-mute">Checking for the extension...</p>}
      {st === "no-extension" && <p className="text-mute">Extension not detected. Load it in Chrome and set NEXT_PUBLIC_EXTENSION_ID in .env.local.</p>}
      {st === "unpaired" && <><p className="text-mute">Extension found but not paired.</p><button className={btn} onClick={() => act(pairExtension)}>Pair extension</button></>}
      {st === "paired" && <><p>Paired. The extension can use your CampusAI account.</p><button className={btn} onClick={() => act(unpairExtension)}>Unpair and delete session data</button></>}
      <label className="flex cursor-pointer items-start gap-3 rounded-md bg-card p-3">
        <input type="checkbox" checked={persist} className="mt-0.5 h-4 w-4 accent-[#2ECC71]"
          onChange={(e) => act(async () => { setPersist((await setConsent("persist_portal_data", e.target.checked)).persist_portal_data); onData(); })} />
        <span>Keep my portal data between sessions. Only structured fields (fees, timetable, attendance, results) are saved, encrypted, and you can delete them any time. Turning this off deletes what is saved.</span>
      </label>
      <button className="text-mute underline" onClick={() => act(async () => { await deleteRecords(); onData(); })}>Delete my saved data</button>
      {err && <p className="text-coral">{err}</p>}
    </div>
  );
}
