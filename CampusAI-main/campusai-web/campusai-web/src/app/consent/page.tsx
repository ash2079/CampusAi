"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

const items = [
  { key: "account", title: "CampusAI account", required: true,
    body: "We store your name, email and login until you delete your account. Portal data is never linked to it and stays session-only." },
  { key: "calendar", title: "Google Calendar", required: false,
    body: "Lets the assistant check conflicts and add reminders. We store an access token, not your calendar contents." },
  { key: "gmail", title: "Gmail", required: false,
    body: "Lets the assistant summarise college mail. We store an access token, not your messages. Messages you ask about are sent to Google's Gemini service." },
];

export default function Consent() {
  const router = useRouter();
  const [on, setOn] = useState<Record<string, boolean>>({ account: true, calendar: false, gmail: false });

  function save() {
    localStorage.setItem("cai_consent", JSON.stringify({ ...on, at: new Date().toISOString() }));
    router.push("/");
  }

  return (
    <main className="mx-auto max-w-xl p-6 py-12">
      <h1 className="text-2xl font-semibold">Choose what CampusAI can use</h1>
      <p className="mt-2 text-sm text-neutral-600">You can change or withdraw any of these later in Settings. CampusAI is not an official university service.</p>
      <ul className="mt-6 divide-y divide-neutral-200 border-y border-neutral-200">
        {items.map(i => (
          <li key={i.key} className="flex items-start gap-4 py-4">
            <input id={i.key} type="checkbox" className="mt-1 h-4 w-4 accent-[#3A44E8]" checked={on[i.key]} disabled={i.required}
              onChange={e => setOn({ ...on, [i.key]: e.target.checked })} />
            <label htmlFor={i.key} className="flex-1">
              <span className="font-medium">{i.title}{i.required && <span className="ml-2 text-xs font-normal text-neutral-500">Required</span>}</span>
              <span className="mt-1 block text-sm text-neutral-600">{i.body}</span>
            </label>
          </li>
        ))}
      </ul>
      <button onClick={save} className="mt-6 rounded-md bg-accent px-5 py-2 font-medium text-white">Save and continue</button>
    </main>
  );
}
