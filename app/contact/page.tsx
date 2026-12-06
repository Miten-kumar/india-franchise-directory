import Link from "next/link";
import { IntakeForm } from "@/components/waitlist-form";
import { contactEmail, contactTopics } from "@/lib/intake";
import { acceptsPublicWrites } from "@/lib/write-db";
export const metadata = {
  title: "Contact FranchiseDekho",
  description:
    "Contact FranchiseDekho with corrections, brand listing requests, partnership enquiries or technical feedback.",
  alternates: { canonical: "/contact" },
};
export default async function Contact({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string }>;
}) {
  const topic = (await searchParams).topic;
  const initial =
    topic && Object.hasOwn(contactTopics, topic) ? topic : "general";
  return (
    <div className="container page booking-page">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link href="/">Discover</Link>
        <span>/</span> Contact
      </nav>
      <div className="booking-launch">
        <div className="booking-story">
          <h1>Contact FranchiseDekho</h1>
          <p>
            Send enquiries, brand corrections, listing requests or technical
            feedback. For a correction, include the profile link and a source if
            you have one.
          </p>
          <p>
            Email <a href={"mailto:" + contactEmail}>{contactEmail}</a>.
          </p>
        </div>
        <IntakeForm
          enabled={acceptsPublicWrites}
          initial={initial}
          type="contact"
        />
      </div>
    </div>
  );
}
