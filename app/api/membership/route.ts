import { validateMembership } from "@/lib/forms";
import { MAX_FILES, MAX_TOTAL_BYTES, sniffFile } from "@/lib/membership-upload";
import { clientIp, clean, isCrossSite, json } from "@/lib/server/http";
import { isMembershipMailConfigured, sendMembershipApplication, sendMembershipConfirmation } from "@/lib/server/membership-mail";
import { rateLimit } from "@/lib/server/rate-limit";
import { isCaptchaConfigured, isCaptchaRequired, verifyCaptcha } from "@/lib/server/recaptcha";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Room for the form fields and multipart framing on top of the files themselves. */
const MAX_BODY_BYTES = MAX_TOTAL_BYTES + 64 * 1024;

/** One line of plain text: no line breaks, so it is safe in an email subject or header. */
const oneLine = (value: unknown, max: number) => clean(value, max).replace(/[\u0000-\u001f\u007f]+/g, " ");

const slug = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "-")
    .slice(0, 40) || "applicant";

/**
 * Membership application (/join): the applicant's name, email, optional phone and the signed form
 * (1 to 3 files: PDF, Word, or photos of the pages). After a reCAPTCHA v3 check, it is emailed with the
 * files attached to the club's membership recipients, and the applicant gets an email confirming it
 * arrived. Nothing is stored on the website.
 */
export async function POST(request: Request) {
  if (isCrossSite(request)) return json({ ok: false, error: "forbidden" }, 403);

  const limited = await rateLimit(`membership:${clientIp(request)}`, 5, 600);
  if (!limited.ok) return json({ ok: false, error: "rate_limited" }, 429, { "Retry-After": String(limited.retryAfter) });

  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return json({ ok: false, error: "invalid", errors: { files: "These files are too large together. The limit is 4 MB." } }, 413);
  }

  let data: FormData;
  try {
    data = await request.formData();
  } catch {
    return json({ ok: false, error: "invalid_body" }, 400);
  }

  // Honeypot filled: accept silently so bots get no signal.
  if (clean(data.get("company"))) return json({ ok: true });

  const fields = {
    name: oneLine(data.get("name"), 100),
    email: oneLine(data.get("email"), 254).toLowerCase(),
    phone: oneLine(data.get("phone"), 20),
    confirm: data.get("confirm") === "yes",
  };
  const errors: Record<string, string | undefined> = { ...validateMembership(fields) };

  const uploads = data.getAll("files").filter((item): item is File => typeof item !== "string" && item.size > 0);
  const total = uploads.reduce((sum, file) => sum + file.size, 0);
  const files: Array<{ filename: string; contentType: string; content: Buffer }> = [];
  if (!uploads.length) errors.files = "Add your signed application form.";
  else if (uploads.length > MAX_FILES) errors.files = `Add up to ${MAX_FILES} files.`;
  else if (total > MAX_TOTAL_BYTES) errors.files = "These files are too large together. The limit is 4 MB.";
  else {
    for (const [index, upload] of uploads.entries()) {
      const content = Buffer.from(await upload.arrayBuffer());
      const kind = sniffFile(content);
      if (!kind) {
        errors.files = "Upload the form as a PDF, a Word document, or photos (JPG, PNG, HEIC).";
        break;
      }
      const part = uploads.length > 1 ? `-${index + 1}` : "";
      files.push({ filename: `membership-application-${slug(fields.name)}${part}.${kind.ext}`, contentType: kind.type, content });
    }
  }

  const invalid = Object.fromEntries(Object.entries(errors).filter(([, message]) => message));
  if (Object.keys(invalid).length) return json({ ok: false, error: "invalid", errors: invalid }, 400);

  if (!isMembershipMailConfigured() || (isCaptchaRequired() && !isCaptchaConfigured())) {
    return json({ ok: false, error: "not_configured" }, 503);
  }

  if (isCaptchaConfigured()) {
    const captcha = await verifyCaptcha(clean(data.get("captcha"), 4000), "membership", clientIp(request));
    if (captcha === "unreachable") return json({ ok: false, error: "upstream_unreachable" }, 502);
    if (captcha === "failed") return json({ ok: false, error: "captcha_failed" }, 400);
  }

  try {
    await sendMembershipApplication({ name: fields.name, email: fields.email, phone: fields.phone, files });
  } catch (error) {
    console.error("Membership application email failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "upstream_error" }, 502);
  }

  // The application has reached the club, so a failed confirmation is logged, not reported as a failure.
  let confirmed = true;
  try {
    await sendMembershipConfirmation({ name: fields.name, email: fields.email });
  } catch (error) {
    confirmed = false;
    console.error("Membership confirmation email failed:", error instanceof Error ? error.message : error);
  }
  return json({ ok: true, confirmed });
}
