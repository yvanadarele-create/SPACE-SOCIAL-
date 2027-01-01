import { useTranslations } from "next-intl";
import { blockUser, report } from "@/app/actions";
import { REPORT_REASONS } from "@/lib/reasons";
import { ActionForm, Modal, ModalCancel, Select, Submit, Textarea } from "./form";

export function ReportButton({ targetType, targetId, name, className = "btn btn-quiet btn-small", trigger, triggerLabel }: { targetType: "user" | "message" | "review"; targetId: string; name: string; className?: string; trigger?: React.ReactNode; triggerLabel?: string }) {
  const t = useTranslations();
  return (
    <Modal trigger={trigger ?? t("safety.report")} triggerLabel={triggerLabel} title={t("safety.reportTitle", { name })} className={className}>
      <ActionForm action={report} hidden={{ targetType, targetId }}>
        <p className="text-muted">{t("safety.reportBody")}</p>
        <Select name="reason" label={t("safety.reason")} options={REPORT_REASONS.map((r) => ({ value: r, label: t(`safety.reasons.${r}`) }))} />
        <Textarea name="details" label={t("safety.details")} optional rows={3} maxLength={1000} />
        <div className="flex flex-wrap gap-2"><Submit className="btn btn-danger">{t("safety.send")}</Submit><ModalCancel>{t("common.cancel")}</ModalCancel></div>
      </ActionForm>
    </Modal>
  );
}
export function BlockButton({ userId, name, className = "btn btn-quiet btn-small" }: { userId: string; name: string; className?: string }) {
  const t = useTranslations();
  return (
    <Modal trigger={t("safety.block")} title={t("safety.blockTitle", { name })} className={className}>
      <ActionForm action={blockUser} hidden={{ userId }}>
        <p>{t("safety.blockBody")}</p>
        <div className="flex flex-wrap gap-2"><Submit className="btn btn-danger">{t("safety.block")}</Submit><ModalCancel>{t("common.cancel")}</ModalCancel></div>
      </ActionForm>
    </Modal>
  );
}
