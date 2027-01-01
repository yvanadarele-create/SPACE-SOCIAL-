import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { ActionForm, Modal, ModalCancel, Submit, type FormAction } from "./form";

/** One button, one question, one decision. */
export function Confirm({ action, hidden, trigger, title, body, confirm, danger, className, triggerLabel }: { action: FormAction; hidden?: Record<string, string>; trigger: ReactNode; title: string; body?: string; confirm: string; danger?: boolean; className?: string; triggerLabel?: string }) {
  const t = useTranslations("common");
  return (
    <Modal trigger={trigger} title={title} className={className} triggerLabel={triggerLabel}>
      <ActionForm action={action} hidden={hidden}>{body && <p>{body}</p>}<div className="flex flex-wrap gap-2"><Submit className={danger ? "btn btn-danger" : "btn btn-primary"}>{confirm}</Submit><ModalCancel>{t("cancel")}</ModalCancel></div></ActionForm>
    </Modal>
  );
}
