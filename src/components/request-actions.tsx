import { useTranslations } from "next-intl";
import { acceptBooking, declineBooking } from "@/app/actions";
import { ActionForm, Modal, ModalCancel, Submit, Textarea } from "./form";

export function RequestActions({ id, size = "" }: { id: string; size?: string }) {
  const t = useTranslations();
  return (
    <>
      <ActionForm action={acceptBooking} hidden={{ id }} className=""><Submit className={`btn btn-primary ${size}`}>{t("booking.accept")}</Submit></ActionForm>
      <Modal trigger={t("booking.decline")} title={t("booking.declineTitle")} className={`btn btn-plain ${size}`}>
        <ActionForm action={declineBooking} hidden={{ id }}>
          <Textarea name="reason" label={t("booking.declineReason")} optional rows={3} maxLength={500} />
          <div className="flex flex-wrap gap-2"><Submit className="btn btn-danger">{t("booking.decline")}</Submit><ModalCancel>{t("common.cancel")}</ModalCancel></div>
        </ActionForm>
      </Modal>
    </>
  );
}
