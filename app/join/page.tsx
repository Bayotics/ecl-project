import type { Metadata } from "next";

import { MembershipForm } from "@/components/forms/MembershipForm";
import { PageIntro } from "@/components/page/PageIntro";
import { PageSection } from "@/components/page/PageSection";
import styles from "@/components/page/page.module.css";
import { ArrowDownIcon } from "@/components/ui/icons";
import { joinCopy } from "@/content/involvement";
import { pages } from "@/content/pages";
import { settings } from "@/content/site";
import { cx } from "@/lib/cx";
import { MEMBERSHIP_FORM_PDF } from "@/lib/membership-upload";
import { pageMetadata } from "@/lib/seo";
import { recaptchaSiteKey } from "@/lib/server/recaptcha";

import join from "./join.module.css";

export const metadata: Metadata = pageMetadata({ title: pages.join.title, description: pages.join.description, path: pages.join.href });

/** Membership: download the club's application form, sign it, and upload it to be emailed to the club. */
export default function JoinPage() {
  const { membershipEmail, phone } = settings.contact;
  return (
    <>
      <PageIntro label={pages.join.label} title={pages.join.title} lead={joinCopy.intro} />
      <PageSection id="apply" title="How to apply">
        <ol className={join.steps}>
          {joinCopy.steps.map((step, index) => (
            <li key={step} className={join.step}>
              <span className={styles.listNumber}>{String(index + 1).padStart(2, "0")}</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
        <ul role="list" className={styles.actions}>
          <li>
            <a href={MEMBERSHIP_FORM_PDF} download className={cx(styles.action, styles.actionPrimary)}>
              Download the form (PDF)
              <ArrowDownIcon size={12} />
            </a>
          </li>
        </ul>
        <div className={join.dues}>
          <p className={join.duesTitle}>Annual membership dues</p>
          <dl className={join.duesList}>
            {joinCopy.dues.map((due) => (
              <div key={due.label}>
                <dt>{due.label}</dt>
                <dd>{due.amount}</dd>
              </div>
            ))}
          </dl>
        </div>
      </PageSection>
      <PageSection id="upload" title="Upload your form" tone="mist">
        <p className={styles.notice}>{joinCopy.notice}</p>
        <MembershipForm siteKey={recaptchaSiteKey()} confirmLabel={joinCopy.confirm} fallbackEmail={membershipEmail} />
      </PageSection>
      <PageSection id="questions" title="Questions">
        <p>
          For questions about membership, email <a href={`mailto:${membershipEmail}`}>{membershipEmail}</a> or call{" "}
          <a href={`tel:${phone.tel}`}>{phone.display}</a>.
        </p>
      </PageSection>
    </>
  );
}
