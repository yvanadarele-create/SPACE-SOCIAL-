import { adminCategory } from "@/app/actions";
import { ActionForm, Check, Input, Modal, ModalCancel, Submit } from "@/components/form";
import { Badge, PageTitle } from "@/components/ui";
import { localized } from "@/i18n/messages";
import { adminPage } from "@/server/admin-page";
import { listCategories } from "@/server/services/admin";

export default async function Categories() {
  const { actor, t, all, locale } = await adminPage();
  const rows = await listCategories(actor);
  const form = (c?: (typeof rows)[number]["c"]) => (
    <ActionForm action={adminCategory} hidden={c ? { id: c.id } : undefined}>
      <div className="grid gap-4 sm:grid-cols-2"><Input name="nameEn" label={t("nameEn")} defaultValue={c?.name.en} /><Input name="nameFr" label={t("nameFr")} defaultValue={c?.name.fr} /></div>
      <Input name="descriptionEn" label={t("descEn")} defaultValue={c?.description.en} /><Input name="descriptionFr" label={t("descFr")} defaultValue={c?.description.fr} />
      <Input name="keywords" label={t("keywords")} optional defaultValue={c?.keywords.join(", ")} /><Input name="sortOrder" type="number" inputMode="numeric" min={0} label={t("order")} className="max-w-32" defaultValue={c?.sortOrder ?? 0} />
      <Check name="active" label={t("activeLabel")} defaultChecked={c?.active ?? true} /><div className="flex flex-wrap gap-2"><Submit>{t("saveCategory")}</Submit><ModalCancel>{all("common.cancel")}</ModalCancel></div>
    </ActionForm>
  );
  return (
    <>
      <PageTitle title={t("categories")}><Modal trigger={t("newCategory")} title={t("newCategory")} className="btn btn-primary">{form()}</Modal></PageTitle>
      <ul className="sheet divide-y divide-line">{rows.map(({ c, mentors }) => { const name = localized(c.name, locale); return <li key={c.id} className="flex items-center justify-between gap-4 px-5 py-4"><div><p className="font-semibold">{name} {!c.active && <Badge>{t("inactive")}</Badge>}</p><p className="text-muted">{localized(c.description, locale)}</p><p className="text-sm text-muted">{t("mentorsIn", { n: mentors })}</p></div><Modal trigger={all("common.edit")} triggerLabel={`${all("common.edit")}: ${name}`} title={name} className="btn btn-plain btn-small">{form(c)}</Modal></li>; })}</ul>
    </>
  );
}
