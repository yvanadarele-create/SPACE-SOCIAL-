import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { currentView, requireActor } from "@/server/session";

/** Sends people to the right place after signing in. */
export default async function Dashboard() {
  const actor = await requireActor();
  redirect({ href: !actor.onboarded && !actor.roles.includes("mentor") ? "/onboarding" : `/${await currentView(actor)}`, locale: await getLocale() });
}
