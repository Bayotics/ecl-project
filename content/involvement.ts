import { causes } from "./causes";
import { published } from "./meta";

/** Interest options for the volunteer form: the published mission areas. */
export const programInterests = () => published(causes).map((cause) => ({ id: cause.slug, label: cause.title }));

export const volunteerInterests = () => [...programInterests(), { id: "events", label: "Club events" }];

/** Copy for the join page. Dues are as printed on the club's membership application form. */
export const joinCopy = {
  intro:
    "Eko Club Louisiana brings together the sons, daughters and friends of Lagos in Louisiana. To apply for membership, download the application form, fill it in, sign it and upload it here.",
  steps: [
    "Download the membership application form (PDF).",
    "Print it, fill it in and sign it. You can also fill it in on your device and add your signature.",
    "Scan or photograph the signed pages, or save them as a PDF, and upload them below.",
  ],
  dues: [
    { label: "Individual", amount: "$300" },
    { label: "Family", amount: "$500" },
  ],
  notice:
    "Sending your form is an application, not confirmation of membership. The club will review it and contact you about the next steps.",
  confirm: "I have filled in and signed the application form I am uploading.",
};

export const volunteerCopy = {
  intro:
    "Give your time and skills to the club's work in Louisiana. Tell us what interests you and when you are usually available, and the club will be in touch.",
  consent: "I agree that Eko Club Louisiana may contact me about volunteering.",
};
