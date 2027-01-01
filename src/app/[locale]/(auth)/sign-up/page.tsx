import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { signUp } from "@/app/actions";
import { ActionForm, Check, Choices, Input, Password, Submit, TimezoneField } from "@/components/form";
import { Link, redirect } from "@/i18n/navigation";
import { one, type Query } from "@/lib/query";
import { getActor } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> { return { title: (await getTranslations("auth"))("signUp") }; }

export default async function SignUp({ searchParams }: { searchParams: Query }) {
  const t = await getTranslations("auth");
  if (await getActor()) redirect({ href: "/dashboard", locale: await getLocale() });
  const mentor = one((await searchParams).as) === "mentor";
  const link = (href: string) => function L(c: React.ReactNode) { return <Link href={href} target="_blank" className="link">{c}</Link>; };
  return (
    <>
      <h1 className="text-4xl">{t("signUp")}</h1>
      <p className="mb-8 mt-3 text-muted">{t("have")} <Link href="/sign-in" className="link font-medium">{t("signIn")}</Link></p>
      <ActionForm action={signUp}>
        <Choices type="radio" name="intent" legend={t("intent")} hint={t("both")} defaultValue={[mentor ? "mentor" : "seeker"]} options={[{ value: "seeker", label: t("seeker") }, { value: "mentor", label: t("mentor") }]} />
        <Input name="name" label={t("name")} autoComplete="name" maxLength={60} />
        <Input name="email" type="email" inputMode="email" label={t("email")} autoComplete="email" />
        <Password name="password" label={t("password")} hint={t("passwordHint")} autoComplete="new-password" />
        <Check name="adult" label={t("adult")} />
        <Check name="terms" label={t.rich("terms", { terms: link("/legal/terms"), privacy: link("/legal/privacy") })} />
        <TimezoneField />
        <Submit className="btn btn-primary w-full">{t("create")}</Submit>
      </ActionForm>
    </>
  );
}
