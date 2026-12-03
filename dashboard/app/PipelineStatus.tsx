"use client";

import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  { auth: { persistSession: false, storageKey: "pipeline-status" } }
);

type Status = { ran_at?: string; status?: string; duration_ms?: number };

export default function PipelineStatus() {
  const [s, setS] = useState<Status | null>(null);

  useEffect(() => {
    supabase.rpc("pipeline_status").then(({ data }) => setS((data as Status) ?? {}));
  }, []);

  if (!s || !s.ran_at) return null;

  return (
    <p className="mt-1 text-xs text-gray-400">
      Data pipeline last ran {new Date(s.ran_at).toLocaleString()} ({s.status}, {s.duration_ms} ms). It refreshes
      automatically every day.
    </p>
  );
}
