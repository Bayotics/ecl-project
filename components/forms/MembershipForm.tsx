"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";

import { track } from "@/lib/analytics";
import { validateMembership } from "@/lib/forms";
import { ACCEPT, MAX_FILES, MAX_TOTAL_BYTES, formatBytes, looksAccepted } from "@/lib/membership-upload";

import { Check, Field, FormStatus, Honeypot } from "./Field";
import styles from "./forms.module.css";

declare global {
  interface Window {
    grecaptcha?: {
      ready(callback: () => void): void;
      execute(siteKey: string, options: { action: string }): Promise<string>;
    };
  }
}

interface MembershipFormProps {
  /** reCAPTCHA v3 site key; without one (local development) no check runs. */
  siteKey: string | null;
  confirmLabel: string;
  /** Where to send the form by email if the website can't. */
  fallbackEmail: string;
}

type Status = "idle" | "submitting" | "success" | "error";
type Errors = Partial<Record<"name" | "email" | "phone" | "files" | "confirm", string>>;
interface Picked {
  id: number;
  file: File;
}

const RECAPTCHA_ACTION = "membership";

/**
 * Phone photos of the signed pages are often several megabytes. Large photos are redrawn at a size
 * that stays sharp for reading (longest side 2200 px, JPEG), so the files fit the upload limit.
 * PDFs, Word files and anything the browser can't draw are sent unchanged.
 */
async function shrinkPhoto(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || /gif|svg/.test(file.type) || file.size <= 1.2 * 1024 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  }
}

/** Waits for Google's script (loaded when the form appears), then gets a token for this submission. */
async function captchaToken(siteKey: string): Promise<string> {
  for (let waited = 0; !window.grecaptcha?.execute; waited += 200) {
    if (waited >= 10000) throw new Error("reCAPTCHA did not load");
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  const recaptcha = window.grecaptcha;
  await new Promise<void>((resolve) => recaptcha.ready(resolve));
  return recaptcha.execute(siteKey, { action: RECAPTCHA_ACTION });
}

function fileErrors(files: Picked[]): string | undefined {
  if (!files.length) return "Add your signed application form.";
  if (files.length > MAX_FILES) return `Add up to ${MAX_FILES} files.`;
  const total = files.reduce((sum, item) => sum + item.file.size, 0);
  if (total > MAX_TOTAL_BYTES) {
    return `These files add up to ${formatBytes(total)}; the limit is 4 MB. Save the form as a PDF, or scan the pages at a lower size.`;
  }
  return undefined;
}

/** Upload of the signed membership application form, emailed to the club by /api/membership. */
export function MembershipForm({ siteKey, confirmLabel, fallbackEmail }: MembershipFormProps) {
  const uid = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(0);
  const [files, setFiles] = useState<Picked[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState("");
  const [sentName, setSentName] = useState("");
  const [confirmedTo, setConfirmedTo] = useState("");

  // Google's script loads only on this page, once the form is on screen.
  useEffect(() => {
    if (!siteKey || document.querySelector("script[data-recaptcha]")) return;
    const script = document.createElement("script");
    script.src = `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(siteKey)}`;
    script.async = true;
    script.dataset.recaptcha = "";
    document.head.append(script);
  }, [siteKey]);

  const fail = (text: string) => {
    setStatus("error");
    setMessage(text);
  };

  const addFiles = async (list: FileList | File[]) => {
    const incoming = Array.from(list);
    if (!incoming.length) return;
    const rejected = incoming.filter((file) => !looksAccepted(file));
    const room = MAX_FILES - files.length;
    const accepted = incoming.filter(looksAccepted).slice(0, Math.max(0, room));
    setPreparing(true);
    const prepared = await Promise.all(accepted.map(shrinkPhoto));
    setPreparing(false);
    const next = [...files, ...prepared.map((file) => ({ id: nextId.current++, file }))];
    setFiles(next);
    const problem = rejected.length
      ? "Upload the form as a PDF, a Word document, or photos (JPG, PNG, HEIC)."
      : incoming.length > room
        ? `You can add up to ${MAX_FILES} files.`
        : fileErrors(next);
    setErrors((current) => ({ ...current, files: problem }));
  };

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.currentTarget.files;
    if (picked) void addFiles(picked);
    event.currentTarget.value = "";
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    void addFiles(event.dataTransfer.files);
  };

  const remove = (id: number) => {
    const next = files.filter((item) => item.id !== id);
    setFiles(next);
    setErrors((current) => ({ ...current, files: next.length ? fileErrors(next) : undefined }));
    inputRef.current?.focus();
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (preparing || status === "submitting") return;
    const form = event.currentTarget;
    const raw = new FormData(form);
    const fields = {
      name: String(raw.get("name") ?? "").trim(),
      email: String(raw.get("email") ?? "").trim(),
      phone: String(raw.get("phone") ?? "").trim(),
      confirm: raw.get("confirm") === "yes",
    };
    const found: Errors = { ...validateMembership(fields), files: fileErrors(files) };
    setErrors(found);
    const invalid = (Object.keys(found) as Array<keyof Errors>).filter((key) => found[key]);
    if (invalid.length) {
      fail("Please correct the highlighted fields.");
      const first = invalid[0] === "files" ? inputRef.current : (form.elements.namedItem(invalid[0]) as HTMLElement | null);
      first?.focus();
      return;
    }

    setStatus("submitting");
    setMessage("Sending your application…");
    const body = new FormData();
    body.set("name", fields.name);
    body.set("email", fields.email);
    body.set("phone", fields.phone);
    body.set("confirm", "yes");
    body.set("company", String(raw.get("company") ?? ""));
    for (const item of files) body.append("files", item.file, item.file.name);

    try {
      if (siteKey) body.set("captcha", await captchaToken(siteKey));
    } catch {
      fail("The security check couldn't load. Check your connection, or turn off any content blocker for this page, then try again.");
      return;
    }

    try {
      const response = await fetch("/api/membership", { method: "POST", body });
      const result = (await response.json().catch(() => ({}))) as { ok?: boolean; confirmed?: boolean; error?: string; errors?: Errors };
      if (response.ok && result.ok) {
        setSentName(fields.name.split(/\s+/)[0] ?? "");
        setConfirmedTo(result.confirmed ? fields.email : "");
        setStatus("success");
        track("Membership application");
      } else if (result.errors && (response.status === 400 || response.status === 413)) {
        setErrors(result.errors);
        fail("Please correct the highlighted fields.");
      } else if (response.status === 413) {
        setErrors({ files: "These files are too large together. The limit is 4 MB." });
        fail("Please correct the highlighted fields.");
      } else if (result.error === "captcha_failed") {
        fail(`The security check didn't let this through. Please try again. If it keeps happening, email your signed form to ${fallbackEmail}.`);
      } else if (response.status === 429) {
        fail("Too many attempts from this connection. Please wait a few minutes and try again; your details are still here.");
      } else if (response.status === 503) {
        fail(`Applications can't be sent from the website just now. Please email your signed form to ${fallbackEmail}.`);
      } else {
        fail("This could not be sent just now. Your details are still here, so please try again in a moment.");
      }
    } catch {
      fail("We couldn't reach the server. Check your connection and try again; your details are still here.");
    }
  };

  if (status === "success") {
    return (
      <div className={styles.confirmation} role="status">
        <h3>Application sent</h3>
        <p>
          Thank you{sentName ? `, ${sentName}` : ""}. Your signed form has been sent to the club. A member of the club will
          contact you about the next steps; this is not yet confirmation of membership.
        </p>
        {confirmedTo && <p>We have also emailed a confirmation to {confirmedTo}.</p>}
      </div>
    );
  }

  const total = files.reduce((sum, item) => sum + item.file.size, 0);
  const filesId = `${uid}-files`;
  const hintId = `${filesId}-hint`;

  return (
    <form className={styles.form} noValidate onSubmit={onSubmit} aria-busy={status === "submitting"}>
      <div className={styles.row}>
        <Field id={`${uid}-name`} label="Full name" error={errors.name}>
          {(props) => <input {...props} name="name" type="text" autoComplete="name" maxLength={100} className={styles.input} />}
        </Field>
        <Field id={`${uid}-email`} label="Email" error={errors.email}>
          {(props) => (
            <input {...props} name="email" type="email" autoComplete="email" inputMode="email" maxLength={254} className={styles.input} />
          )}
        </Field>
      </div>
      <div className={styles.row}>
        <Field id={`${uid}-phone`} label="Phone" optional error={errors.phone}>
          {(props) => <input {...props} name="phone" type="tel" autoComplete="tel" maxLength={20} className={styles.input} />}
        </Field>
      </div>

      <div className={styles.field} data-invalid={errors.files ? "true" : undefined}>
        <span className={styles.label} id={`${filesId}-label`}>
          Signed application form
        </span>
        <div
          className={styles.dropzone}
          data-dragging={dragging ? "true" : undefined}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <input
            ref={inputRef}
            id={filesId}
            name="files"
            type="file"
            multiple
            accept={ACCEPT}
            className={styles.fileInput}
            onChange={onPick}
            disabled={files.length >= MAX_FILES}
            aria-labelledby={`${filesId}-label ${filesId}-button`}
            aria-describedby={errors.files ? `${hintId} ${filesId}-error` : hintId}
            aria-invalid={errors.files ? true : undefined}
          />
          <label htmlFor={filesId} id={`${filesId}-button`} className={styles.choose}>
            {files.length ? "Add another file" : "Choose files"}
          </label>
          <p id={hintId} className={styles.hint}>
            {preparing
              ? "Preparing your files…"
              : `PDF, Word or photos of each page (JPG, PNG, HEIC). Up to ${MAX_FILES} files, 4 MB in total. You can also drop them here.`}
          </p>
        </div>
        {files.length ? (
          <ul className={styles.files} aria-label="Files to send">
            {files.map((item) => (
              <li key={item.id} className={styles.fileRow}>
                <span className={styles.fileName}>{item.file.name}</span>
                <span className={styles.fileSize}>{formatBytes(item.file.size)}</span>
                <button type="button" className={styles.remove} onClick={() => remove(item.id)} aria-label={`Remove ${item.file.name}`}>
                  Remove
                </button>
              </li>
            ))}
            {files.length > 1 ? <li className={styles.fileTotal}>Total {formatBytes(total)}</li> : null}
          </ul>
        ) : null}
        {errors.files ? (
          <p id={`${filesId}-error`} className={styles.error}>
            {errors.files}
          </p>
        ) : null}
      </div>

      <Check id={`${uid}-confirm`} name="confirm" label={confirmLabel} error={errors.confirm} />
      <Honeypot id={`${uid}-company`} />
      <div className={styles.actions}>
        <button type="submit" className={styles.submit} disabled={status === "submitting" || preparing}>
          {status === "submitting" ? "Sending…" : "Send application"}
        </button>
        <FormStatus status={status} message={message} />
        {siteKey ? (
          <p className={styles.legal}>
            This form is protected by reCAPTCHA, and the Google{" "}
            <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">
              Privacy Policy
            </a>{" "}
            and{" "}
            <a href="https://policies.google.com/terms" target="_blank" rel="noreferrer">
              Terms of Service
            </a>{" "}
            apply.
          </p>
        ) : null}
      </div>
    </form>
  );
}
