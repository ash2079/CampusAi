"use client";
import { X } from "lucide-react";
import { Source } from "@/lib/academicStore";

export default function IntegrationModal({ source, onToggle, onClose, children }: { source: Source; onToggle: (id: string) => void; onClose: () => void; children?: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div role="dialog" aria-label={source.name} onClick={e => e.stopPropagation()} className="w-full max-w-sm rounded-lg border border-hair bg-char p-5 text-fg">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">{source.name}</h2>
          <button aria-label="Close" onClick={onClose} className="text-mute"><X size={16} /></button>
        </div>
        <p className="mb-4 text-sm text-mute">{source.note}</p>
        <dl className="mb-4 space-y-1 text-sm">
          <div className="flex justify-between"><dt className="text-mute">Status</dt><dd>{source.consent ? "Syncing" : "Paused"}</dd></div>
          <div className="flex justify-between"><dt className="text-mute">Last synced</dt><dd>{!source.consent ? "Not syncing" : source.id === "classroom" || source.id === "gmail" ? "Fetched when you ask" : source.lastSynced}</dd></div>
        </dl>
        {source.id !== "ext" && <label className="flex cursor-pointer items-start gap-3 rounded-md bg-card p-3 text-sm">
          <input type="checkbox" checked={source.consent} onChange={() => onToggle(source.id)} className="mt-0.5 h-4 w-4 accent-[#2ECC71]" />
          <span>Allow CampusAI to sync this source (DPDP Act consent). Turn off to disconnect; you can withdraw at any time.</span>
        </label>}
        {children}
      </div>
    </div>
  );
}
