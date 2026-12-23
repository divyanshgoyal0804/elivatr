"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { submitCareer, submitContact } from "@/app/actions/forms";
import type { FormState } from "@/lib/forms/handle";
import { RESUME_MIME, validateResumeDeclared } from "@/lib/forms/schemas";

const initial: FormState = { status: "idle" };
const HP = "hp_confirm";

function useFocusFirstInvalid(state: FormState) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status !== "error" || !state.fieldErrors) return;
    ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);
  return ref;
}

/** Two always-present regions: errors are announced assertively (role=alert), success politely (role=status). */
function Status({ state }: { state: FormState }) {
  return (
    <>
      <div className="pf-status" role="alert">
        {state.status === "error" && state.message ? <p data-status="error">{state.message}</p> : null}
      </div>
      <div className="pf-status" role="status">
        {state.status === "success" && state.message ? <p data-status="success">{state.message}</p> : null}
      </div>
    </>
  );
}

function Hidden({ token }: { token: string }) {
  return (
    <>
      <input type="hidden" name="form_token" value={token} />
      {/* Honeypot: invisible to people and assistive tech; bots fill it. */}
      <div className="pf-hp" aria-hidden="true">
        <input type="text" name={HP} tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
    </>
  );
}

function Field({
  id, label, error, hideLabel, children,
}: { id: string; label: string; error?: string; hideLabel?: boolean; children: (p: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode }) {
  const eid = `${id}-err`;
  return (
    <div className="pf-field">
      <label htmlFor={id} className={hideLabel ? "visually-hidden" : "pf-label"}>{label}</label>
      {children({ id, ...(error ? { "aria-invalid": true as const, "aria-describedby": eid } : {}) })}
      {error ? <p className="pf-err" id={eid}>{error}</p> : null}
    </div>
  );
}

export interface ContactFormProps {
  token: string;
  labels: { name: string; company: string; phone: string; email: string; services: string; budget: string; link: string; message: string; submit: string };
  services: string[];
}

export function ContactForm({ token, labels, services }: ContactFormProps) {
  const [state, action, pending] = useActionState(submitContact, initial);
  const ref = useFocusFirstInvalid(state);
  const v = (k: string) => (typeof state.values?.[k] === "string" ? (state.values[k] as string) : "");
  const chosen = Array.isArray(state.values?.services) ? (state.values!.services as string[]) : [];
  const e = state.fieldErrors ?? {};
  return (
    <form ref={ref} action={action} className="pf" noValidate>
      <Hidden token={state.token ?? token} />
      <div className="pf-row">
        <Field id="c-name" label={labels.name} error={e.name}>
          {(p) => <input {...p} className="pf-input" name="name" type="text" autoComplete="name" required aria-required defaultValue={v("name")} />}
        </Field>
        <Field id="c-company" label={labels.company} error={e.company}>
          {(p) => <input {...p} className="pf-input" name="company" type="text" autoComplete="organization" defaultValue={v("company")} />}
        </Field>
      </div>
      <div className="pf-row">
        <Field id="c-phone" label={labels.phone} error={e.phone}>
          {(p) => <input {...p} className="pf-input" name="phone" type="tel" autoComplete="tel" inputMode="tel" required aria-required defaultValue={v("phone")} />}
        </Field>
        <Field id="c-email" label={labels.email} error={e.email}>
          {(p) => <input {...p} className="pf-input" name="email" type="email" autoComplete="email" required aria-required defaultValue={v("email")} />}
        </Field>
      </div>
      <fieldset className="pf-fieldset">
        <legend className="pf-label">{labels.services}</legend>
        <div className="pf-checks">
          {services.map((s, i) => (
            <label key={s} className="pf-check" htmlFor={`c-svc-${i}`}>
              <input id={`c-svc-${i}`} type="checkbox" name="services" value={s} defaultChecked={chosen.includes(s)} />
              <span>{s}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="pf-row">
        <Field id="c-budget" label={labels.budget} error={e.budget}>
          {(p) => <input {...p} className="pf-input" name="budget" type="text" defaultValue={v("budget")} />}
        </Field>
        <Field id="c-link" label={labels.link} error={e.link}>
          {(p) => <input {...p} className="pf-input" name="link" type="text" inputMode="url" autoComplete="url" defaultValue={v("link")} />}
        </Field>
      </div>
      <Field id="c-message" label={labels.message} error={e.message}>
        {(p) => <textarea {...p} className="pf-input pf-textarea" name="message" rows={6} required aria-required defaultValue={v("message")} />}
      </Field>
      <Status state={state} />
      <button type="submit" className="cta-button pf-submit" disabled={pending} aria-disabled={pending}>
        {labels.submit}
      </button>
    </form>
  );
}

export interface CareerFormProps {
  token: string;
  labels: { name: string; email: string; phone: string; jobProfile: string; resume: string; submit: string };
}

/** Uploads the CV straight to private storage (presigned PUT) and returns its object key. Throws a person-readable message. */
async function uploadResume(file: File, token: string, honeypot: string): Promise<string> {
  const declared = validateResumeDeclared({ filename: file.name, bytes: file.size });
  if (!declared.ok) throw new Error(declared.error);
  let res: Response;
  try {
    res = await fetch("/api/career/resume/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, filename: file.name, bytes: file.size, [HP]: honeypot }) });
  } catch {
    throw new Error("Could not reach the server. Check your connection and try again");
  }
  const j = (await res.json().catch(() => ({}))) as { key?: string; url?: string; headers?: Record<string, string>; error?: string };
  if (!res.ok || !j.key || !j.url) throw new Error(j.error ?? "Could not start the upload. Please try again");
  try {
    const put = await fetch(j.url, { method: "PUT", headers: j.headers ?? { "Content-Type": RESUME_MIME[declared.ext] }, body: file });
    if (!put.ok) throw new Error("rejected");
  } catch {
    throw new Error("The upload did not complete. Please try again");
  }
  return j.key;
}

export function CareerForm({ token, labels }: CareerFormProps) {
  const [state, action, pending] = useActionState(submitCareer, initial);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | undefined>();
  const ref = useFocusFirstInvalid(state);
  const v = (k: string) => (typeof state.values?.[k] === "string" ? (state.values[k] as string) : "");
  const e: Record<string, string | undefined> = { ...(state.fieldErrors ?? {}), ...(uploadError ? { resume: uploadError } : {}) };
  const busy = pending || uploading;
  // The CV never goes through the server action (hosting caps request bodies); the action gets only the object key.
  async function submit(fd: FormData) {
    const file = fd.get("resume");
    fd.delete("resume");
    setUploadError(undefined);
    if (file instanceof File && file.size > 0) {
      setUploading(true);
      try {
        fd.set("resumeKey", await uploadResume(file, String(fd.get("form_token") ?? ""), String(fd.get(HP) ?? "")));
        fd.set("resumeName", file.name);
      } catch (err) {
        setUploadError((err as Error).message);
        ref.current?.querySelector<HTMLElement>("#k-resume")?.focus();
        return;
      } finally {
        setUploading(false);
      }
    }
    startTransition(() => action(fd));
  }
  return (
    <form ref={ref} action={submit} className="pf" noValidate>
      <Hidden token={state.token ?? token} />
      <Field id="k-name" label={labels.name} error={e.name} hideLabel>
        {(p) => <input {...p} className="pf-input" name="name" type="text" placeholder={labels.name} autoComplete="name" required aria-required defaultValue={v("name")} />}
      </Field>
      <Field id="k-email" label={labels.email} error={e.email} hideLabel>
        {(p) => <input {...p} className="pf-input" name="email" type="email" placeholder={labels.email} autoComplete="email" required aria-required defaultValue={v("email")} />}
      </Field>
      <Field id="k-phone" label={labels.phone} error={e.phone} hideLabel>
        {(p) => <input {...p} className="pf-input" name="phone" type="tel" placeholder={labels.phone} autoComplete="tel" required aria-required defaultValue={v("phone")} />}
      </Field>
      <Field id="k-job" label={labels.jobProfile} error={e.jobProfile} hideLabel>
        {(p) => <input {...p} className="pf-input" name="jobProfile" type="text" placeholder={labels.jobProfile} required aria-required defaultValue={v("jobProfile")} />}
      </Field>
      <Field id="k-resume" label={labels.resume} error={e.resume}>
        {(p) => <input {...p} className="pf-input pf-file" name="resume" type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" />}
      </Field>
      <Status state={state} />
      <button type="submit" className="cta-button pf-submit" disabled={busy} aria-disabled={busy}>
        {labels.submit}
      </button>
    </form>
  );
}
