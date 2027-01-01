"use client";

import { useState } from "react";
import { adminPayoutDetails } from "@/app/actions";
import { ActionForm, Submit } from "./form";

export function PayoutDetails({ mentorId, label, note }: { mentorId: string; label: string; note: string }) {
  const [d, setD] = useState<{ method: string | null; details: string } | null>(null);
  if (d) return <p className="whitespace-pre-line rounded-2xl bg-white/5 p-3">{d.details}</p>;
  return <ActionForm keepOpen action={adminPayoutDetails} hidden={{ mentorId }} onSuccess={(x) => setD(x as typeof d)} className=""><Submit className="btn btn-quiet btn-small">{label}</Submit><p className="text-sm text-muted">{note}</p></ActionForm>;
}
