import Link from "next/link";
import { contactEmail } from "@/lib/intake";

export const metadata = {
  title: "Privacy and data use",
  alternates: { canonical: "/privacy" },
};
export default function Page() {
  return (
    <div className="container page">
      <h1>Privacy and data use</h1>
      <div className="stack reading-width">
        <section className="panel">
          <h2>Contact and waitlist details</h2>
          <p>
            Our editorial team uses the information you send to reply to your
            enquiry or follow up on the feature you selected. These details are
            stored in a restricted inbox.
          </p>
        </section>
        <section className="panel">
          <h2>Directory analytics</h2>
          <p>
            We count common searches, searches with no results, profile views,
            comparison actions and clicks on official application links. We
            filter search terms that look like email addresses, links or phone
            numbers and keep daily aggregates for up to 90 days of reporting.
            Browser Do Not Track and Global Privacy Control settings turn off
            browser events.
          </p>
          <p>
            Your comparison selection is stored in your browser. The financial
            calculator keeps your assumptions on the page.
          </p>
        </section>
        <p>
          For a question about your information,{" "}
          <Link className="inline-link" href="/contact">
            contact FranchiseDekho
          </Link>{" "}
          or email{" "}
          <a className="inline-link" href={"mailto:" + contactEmail}>
            {contactEmail}
          </a>
          .
        </p>
      </div>
    </div>
  );
}
