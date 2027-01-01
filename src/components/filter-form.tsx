import type { ReactNode } from "react";

/** A plain GET form: the filters live in the address, so a view can be bookmarked and the back button works. */
export function FilterForm({ children, submit, action }: { children: ReactNode; submit: string; action: string }) {
  return <form action={action} className="mb-6 flex flex-wrap items-end gap-3">{children}<button className="btn btn-plain">{submit}</button></form>;
}
export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="block"><span className="mb-1.5 block font-medium">{label}</span>{children}</label>;
