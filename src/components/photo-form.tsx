import { useTranslations } from "next-intl";
import { removeAvatar, uploadAvatar } from "@/app/actions";
import { ActionForm, Input, Submit } from "./form";
import { Avatar } from "./ui";

export function PhotoForm({ name, fileId }: { name: string; fileId: string | null }) {
  const t = useTranslations("mentorApp");
  return (
    <div className="flex flex-wrap items-start gap-5">
      <Avatar name={name} fileId={fileId} size={88} />
      <div className="min-w-0 flex-1 basis-64 space-y-3">
        <ActionForm action={uploadAvatar} resetOnSuccess className="space-y-3"><Input name="file" type="file" accept="image/jpeg,image/png,image/webp" label={t("photo")} hint={t("photoHint")} /><Submit className="btn btn-plain">{t("uploadPhoto")}</Submit></ActionForm>
        {fileId && <ActionForm action={removeAvatar} className=""><Submit className="btn btn-quiet btn-small">{t("removePhoto")}</Submit></ActionForm>}
      </div>
    </div>
  );
}
