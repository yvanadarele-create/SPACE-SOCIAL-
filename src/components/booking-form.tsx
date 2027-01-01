"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { proposeReschedule, requestBooking } from "@/app/actions";
import { ActionForm, Submit, Textarea } from "./form";
import { BookingAssistant, SlotPicker } from "./slot-picker";

export function BookingForm({ mentorId, slots, tz }: { mentorId: string; slots: string[]; tz: string }) {
  const t = useTranslations("booking");
  const [picked, setPicked] = useState("");
  return (
    <div className="space-y-5">
      {slots.length > 0 && <BookingAssistant mentorId={mentorId} tz={tz} onPick={setPicked} />}
      <ActionForm action={requestBooking} hidden={{ mentorId }}>
        <SlotPicker slots={slots} tz={tz} value={picked} onPick={setPicked} />
        {slots.length > 0 && <><Textarea name="description" label={t("describe")} hint={t("describeHint")} maxLength={1500} /><Submit className="btn btn-primary w-full">{t("request")}</Submit><p className="text-sm text-muted">{t("requestNote")} {t("policy")}</p></>}
      </ActionForm>
    </div>
  );
}
export function RescheduleForm({ id, slots, tz }: { id: string; slots: string[]; tz: string }) {
  const t = useTranslations("booking");
  return <ActionForm action={proposeReschedule} hidden={{ id }}><SlotPicker slots={slots} tz={tz} />{slots.length > 0 && <Submit>{t("moveSend")}</Submit>}</ActionForm>;
}
