"use client";
import { useEffect, useRef, useState } from "react";
import { googleApi } from "@/lib/google";

export default function Callback() {
  const done = useRef(false);
  const [msg, setMsg] = useState("Connecting...");
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    const q = new URLSearchParams(location.search);
    googleApi("/api/google/finish", "POST", { code: q.get("code"), state: q.get("state") })
      .then(() => location.replace("/"))
      .catch((e) => setMsg(e.message));
  }, []);
  return <p className="p-6">{msg}</p>;
}