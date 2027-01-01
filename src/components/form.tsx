"use client";

import { Eye, EyeOff, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { createContext, startTransition, useActionState, useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { FormState } from "@/server/action";

/* ---------- Short confirmations ---------- */

let current: { text: string; at: number } | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export function toast(text: string) {
  const mine = (current = { text, at: Date.now() });
  emit();
  setTimeout(() => { if (current === mine) { current = null; emit(); } }, 6000);
}
export function Toaster({ close }: { close: string }) {
  const t = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => current, () => null);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-24 lg:bottom-6 z-50 flex justify-center">
      {t && <div key={t.at} className="toast pointer-events-auto flex items-center gap-3 glass-solid rounded-full py-2 pl-5 pr-2 font-medium text-white shadow-lg">{t.text}<button type="button" aria-label={close} onClick={() => { current = null; emit(); }} className="rounded-full p-2 hover:bg-white/10"><X aria-hidden className="size-4" /></button></div>}
    </div>
  );
}

/* ---------- Dialog ---------- */

const ModalContext = createContext<(() => void) | null>(null);
export function Modal({ trigger, title, children, className = "btn btn-plain", triggerLabel }: { trigger: ReactNode; title: string; children: ReactNode; className?: string; triggerLabel?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const id = useId();
  const t = useTranslations("common");
  return (
    <>
      <button type="button" className={className} aria-label={triggerLabel} onClick={() => { setOpen(true); ref.current?.showModal(); }}>{trigger}</button>
      <dialog ref={ref} className="modal" aria-labelledby={id} onClose={() => setOpen(false)} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={id} className="text-2xl">{title}</h2>
          <button type="button" aria-label={t("close")} onClick={() => ref.current?.close()} className="-mr-2 -mt-1 rounded-full p-2 hover:bg-white/10"><X aria-hidden className="size-5" /></button>
        </div>
        <ModalContext value={() => ref.current?.close()}>{open && children}</ModalContext>
      </dialog>
    </>
  );
}
export function ModalCancel({ children }: { children: ReactNode }) {
  const close = useContext(ModalContext);
  return <button type="button" className="btn btn-plain" onClick={() => close?.()}>{children}</button>;
}

/* ---------- Form ---------- */

const START: FormState = { ok: false, at: 0 };
const FormContext = createContext<{ fields: Record<string, string>; pending: boolean }>({ fields: {}, pending: false });
export type FormAction = (prev: FormState, fd: FormData) => Promise<FormState>;

/** Shows progress, field errors and the result. What was typed stays in place when something has to be corrected. */
export function ActionForm({ action, children, className = "space-y-5", hidden, resetOnSuccess = false, onSuccess, sent, label, keepOpen = false }: {
  action: FormAction; children: ReactNode; className?: string; hidden?: Record<string, string>; resetOnSuccess?: boolean; onSuccess?: (data: unknown) => void; sent?: ReactNode; label?: string; /** Leaves the surrounding dialog open, for a form that shows its answer there. */ keepOpen?: boolean;
}) {
  // Confirmed here and not in the effect below: a form that disappears with its success ("Accept") never runs that effect.
  const [state, dispatch, pending] = useActionState(async (prev: FormState, fd: FormData) => {
    const next = await action(prev, fd);
    if (next?.ok && next.message) toast(next.message);
    return next;
  }, START);
  const form = useRef<HTMLFormElement>(null);
  const close = useContext(ModalContext);
  const success = useRef(onSuccess);
  useEffect(() => { success.current = onSuccess; });
  useEffect(() => {
    if (!state.at) return;
    if (state.ok) {
      if (resetOnSuccess) form.current?.reset();
      success.current?.(state.data);
      if (!keepOpen) close?.();
    } else {
      const first = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      (first ?? form.current?.querySelector<HTMLElement>("[data-form-error]"))?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once for each answer from the server
  }, [state.at]);
  if (sent && state.ok) return <div role="status">{sent}</div>;
  return (
    <form ref={form} action={dispatch} noValidate aria-label={label} className={className} onSubmit={(e) => {
      e.preventDefault();
      if (pending) return;
      const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
      startTransition(() => dispatch(fd));
    }}>
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {!state.ok && state.message && <p role="alert" tabIndex={-1} data-form-error className="rounded-2xl bg-rose-soft px-4 py-3 font-medium text-rose">{state.message}</p>}
      <FormContext value={{ fields: state.ok ? {} : (state.fields ?? {}), pending }}>{children}</FormContext>
    </form>
  );
}
export function Submit({ children, className = "btn btn-primary", name, value, label }: { children: ReactNode; className?: string; name?: string; value?: string; label?: string }) {
  const { pending } = useContext(FormContext);
  return <button type="submit" name={name} value={value} aria-label={label} aria-busy={pending} disabled={pending} className={className}>{children}</button>;
}

/* ---------- Fields ---------- */

type Base = { name: string; label: ReactNode; hint?: ReactNode; optional?: boolean; className?: string };
function useField(name: string, hint: ReactNode) {
  const id = useId();
  const error = useContext(FormContext).fields[name.replace("[]", "")];
  return { id, error, aria: { id, "aria-invalid": !!error, "aria-describedby": [hint && `${id}-h`, error && `${id}-e`].filter(Boolean).join(" ") || undefined } };
}
function Wrap({ id, label, hint, optional, error, className = "", children }: Omit<Base, "name"> & { id: string; error?: string; children: ReactNode }) {
  const t = useTranslations("common");
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block font-medium">{label}{optional && <span className="font-normal text-muted"> ({t("optional")})</span>}</label>
      {children}
      {hint && <p id={`${id}-h`} className="mt-1.5 text-sm text-muted">{hint}</p>}
      {error && <p id={`${id}-e`} className="mt-1.5 text-sm font-medium text-rose">{error}</p>}
    </div>
  );
}
type InputProps = Base & { type?: string; defaultValue?: string | number; autoComplete?: string; placeholder?: string; min?: string | number; max?: string | number; step?: string | number; inputMode?: "numeric" | "decimal" | "email" | "url"; accept?: string; maxLength?: number };
export function Input({ name, label, hint, optional, className, type = "text", ...rest }: InputProps) {
  const f = useField(name, hint);
  return <Wrap id={f.id} label={label} hint={hint} optional={optional} error={f.error} className={className}><input {...f.aria} {...rest} type={type} name={name} aria-required={!optional} className="input" /></Wrap>;
}
export function Password({ name, label, hint, autoComplete }: Base & { autoComplete: "current-password" | "new-password" }) {
  const f = useField(name, hint);
  const t = useTranslations("auth");
  const [show, setShow] = useState(false);
  return (
    <Wrap id={f.id} label={label} hint={hint} error={f.error}>
      <div className="relative">
        <input {...f.aria} type={show ? "text" : "password"} name={name} autoComplete={autoComplete} aria-required className="input !pr-12" />
        <button type="button" aria-label={show ? t("hide") : t("show")} aria-pressed={show} onClick={() => setShow(!show)} className="absolute inset-y-0 right-0 px-3.5 text-muted hover:text-ink">{show ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}</button>
      </div>
    </Wrap>
  );
}
export function Textarea({ name, label, hint, optional, className, rows = 4, defaultValue, id: fixed, maxLength }: Base & { rows?: number; defaultValue?: string; id?: string; maxLength?: number }) {
  const f = useField(name, hint);
  const id = fixed ?? f.id;
  return <Wrap id={id} label={label} hint={hint} optional={optional} error={f.error} className={className}><textarea {...f.aria} id={id} aria-describedby={[hint && `${id}-h`, f.error && `${id}-e`].filter(Boolean).join(" ") || undefined} name={name} rows={rows} maxLength={maxLength} defaultValue={defaultValue} aria-required={!optional} className="input" /></Wrap>;
}
export function Select({ name, label, hint, optional, className, options, defaultValue }: Base & { options: { value: string; label: string }[]; defaultValue?: string }) {
  const f = useField(name, hint);
  return <Wrap id={f.id} label={label} hint={hint} optional={optional} error={f.error} className={className}><select {...f.aria} name={name} defaultValue={defaultValue} className="input">{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></Wrap>;
}
export function Check({ name, label, hint, defaultChecked }: { name: string; label: ReactNode; hint?: ReactNode; defaultChecked?: boolean }) {
  const f = useField(name, hint);
  return (
    <div>
      <label className="flex items-start gap-3"><input {...f.aria} type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-1 size-5 shrink-0 accent-purple" /><span>{label}</span></label>
      {hint && <p id={`${f.id}-h`} className="ml-8 mt-1 text-sm text-muted">{hint}</p>}
      {f.error && <p id={`${f.id}-e`} className="ml-8 mt-1 text-sm font-medium text-rose">{f.error}</p>}
    </div>
  );
}
/** A group of boxes or of single choices, drawn as chips that grow with their text. */
export function Choices({ name, legend, hint, options, defaultValue = [], type = "checkbox", optional }: { name: string; legend: string; hint?: string; options: { value: string; label: string }[]; defaultValue?: string[]; type?: "checkbox" | "radio"; optional?: boolean }) {
  const f = useField(name, hint);
  const t = useTranslations("common");
  return (
    <fieldset aria-describedby={f.aria["aria-describedby"]}>
      <legend className="mb-2 font-medium">{legend}{optional && <span className="font-normal text-muted"> ({t("optional")})</span>}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className="relative rounded-full border transition-colors hover:border-white/35 border-white/15 bg-white/5 px-3.5 py-2 has-checked:border-violet has-checked:bg-purple-soft has-checked:font-semibold has-checked:text-snow has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-violet">
            <input type={type} name={type === "checkbox" ? `${name}[]` : name} value={o.value} defaultChecked={defaultValue.includes(o.value)} aria-invalid={!!f.error} className="absolute inset-0 opacity-0" />{o.label}
          </label>
        ))}
      </div>
      {hint && <p id={`${f.id}-h`} className="mt-1.5 text-sm text-muted">{hint}</p>}
      {f.error && <p id={`${f.id}-e`} className="mt-1.5 text-sm font-medium text-rose">{f.error}</p>}
    </fieldset>
  );
}
/** Filled in by the browser, so that nobody has to find their time zone in a list when they join. */
export function TimezoneField() {
  const tz = useSyncExternalStore(() => () => {}, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => "UTC");
  return <input type="hidden" name="timezone" value={tz} />;
}
