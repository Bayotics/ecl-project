import "server-only";

import { settings } from "@/content/site";
import { isEmailConfigured, sendridge } from "@/lib/auth/mailer";
import { isValidEmail } from "@/lib/email";

/**
 * Emails an uploaded membership application, with the signed form attached, through Sendridge. It is
 * sent from and to the club's membership mailbox, plus anyone listed in MEMBERSHIP_EMAIL_TO (separated
 * by commas; kept out of the code because the repository is public).
 */
export const membershipRecipients = () => {
  const extra = (process.env.MEMBERSHIP_EMAIL_TO ?? "")
    .split(/[,;\s]+/)
    .map((address) => address.trim().toLowerCase())
    .filter(isValidEmail);
  return [...new Set([settings.contact.membershipEmail, ...extra])];
};

export const isMembershipMailConfigured = () => isEmailConfigured();

export interface MembershipApplication {
  name: string;
  email: string;
  phone: string;
  files: Array<{ filename: string; contentType: string; content: Buffer }>;
}

export async function sendMembershipApplication(application: MembershipApplication) {
  const { name, email, phone, files } = application;
  const submitted = new Date().toLocaleString("en-US", { timeZone: "America/Chicago", dateStyle: "long", timeStyle: "short" });
  const text = [
    "A new membership application was sent from the Join page of the Eko Club Louisiana website.",
    "",
    `Name: ${name}`,
    `Email: ${email}`,
    `Phone: ${phone || "not given"}`,
    `Sent: ${submitted} (Central Time)`,
    "",
    `The signed application form is attached (${files.length === 1 ? "1 file" : `${files.length} files`}).`,
    "Reply to this email to answer the applicant directly.",
  ].join("\n");

  await sendridge({
    from: settings.contact.membershipEmail,
    fromName: "Eko Club Louisiana Membership",
    to: membershipRecipients(),
    replyTo: { name, address: email },
    subject: `Membership application: ${name}`,
    text,
    attachments: files,
  });
}
