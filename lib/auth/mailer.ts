import "server-only";

/**
 * The website's emails, sent through Sendridge's REST API (POST https://api.sendridge.com/v1/emails/send).
 * Needs SENDRIDGE_API_KEY (an `sr_…` server key with the sendEmail permission) and EMAIL_FROM, an address
 * on ekoclublouisiana.org, the domain verified in the Sendridge dashboard. Account emails (confirm
 * address, reset password) come from EMAIL_FROM; other emails may name another address on that domain.
 */
export const isEmailConfigured = () => Boolean(process.env.SENDRIDGE_API_KEY && process.env.EMAIL_FROM);

export interface OutgoingEmail {
  /** One address, or up to 50. */
  to: string | string[];
  subject: string;
  text: string;
  /** Sender address; defaults to EMAIL_FROM. Must be on the verified domain. */
  from?: string;
  /** Shown as the sender's name. */
  fromName?: string;
  replyTo?: { name: string; address: string };
  /** Up to 10 files, 10 MB in total (Sendridge's limits). */
  attachments?: Array<{ filename: string; contentType: string; content: Buffer }>;
}

/** A display name safe inside `Name <address>`. */
const displayName = (name: string) => `"${name.replace(/["\\\r\n]/g, "")}"`;

export async function sendridge(email: OutgoingEmail) {
  if (!isEmailConfigured()) throw new Error("Email is not configured. Add SENDRIDGE_API_KEY and EMAIL_FROM.");
  const from = email.from ?? process.env.EMAIL_FROM!;
  const response = await fetch("https://api.sendridge.com/v1/emails/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.SENDRIDGE_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: `${displayName(email.fromName ?? "Eko Club Louisiana")} <${from}>`,
      to: email.to,
      subject: email.subject,
      text: email.text,
      ...(email.replyTo ? { replyTo: `${displayName(email.replyTo.name)} <${email.replyTo.address}>` } : {}),
      ...(email.attachments?.length
        ? {
            attachments: email.attachments.map((file) => ({
              filename: file.filename,
              contentType: file.contentType,
              content: file.content.toString("base64"),
            })),
          }
        : {}),
    }),
    signal: AbortSignal.timeout(20000),
    cache: "no-store",
  });
  // 202 Accepted: queued for delivery.
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: string; code?: string } | null;
    throw new Error(`Sendridge rejected the email (${response.status}${body?.code ? `, ${body.code}` : ""}${body?.message ? `: ${body.message}` : ""}).`);
  }
}

/** Account emails (confirm address, reset password) from EMAIL_FROM. */
export const sendEmail = (to: string, subject: string, text: string) => sendridge({ to, subject, text });
