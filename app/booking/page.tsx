import type { Metadata } from "next";
import Link from "next/link";
import { Clock, ShieldCheck, Sparkles } from "lucide-react";
import { IntakeForm } from "@/components/waitlist-form";
import { BrandListingForm } from "@/components/brand-listing-form";
import { contactEmail, waitlistTopics } from "@/lib/intake";
import { acceptsPublicWrites } from "@/lib/write-db";
export const metadata: Metadata = {
  title: "Franchise waitlist",
  description:
    "Register interest in franchise booking, brand listing, buying, selling or marketplace access.",
  alternates: { canonical: "/booking" },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ interest?: string }>;
}) {
  const interest = (await searchParams).interest;
  const listing = interest === "list";
  const initial =
    interest && Object.hasOwn(waitlistTopics, interest) ? interest : "book";
  return (
    <div className="container page booking-page">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link href="/">Discover</Link>
        <span>/</span> {listing ? "Add your brand" : "Waitlist"}
      </nav>
      {listing ? (
        <div className="brand-listing-page">
          <div className="brand-listing-intro">
            <h1>Add your brand</h1>
            <p>
              Tell us about your franchise so our editorial team can research
              and list it.
            </p>
            <ul className="lf-points">
              <li>
                <Clock size={14} aria-hidden="true" /> About 2 minutes
              </li>
              <li>
                <Sparkles size={14} aria-hidden="true" /> Free to list
              </li>
              <li>
                <ShieldCheck size={14} aria-hidden="true" /> Reviewed by our editors
              </li>
            </ul>
          </div>
          <BrandListingForm enabled={acceptsPublicWrites} />
          <p className="subtle brand-listing-contact">
            Questions? Email{" "}
            <a href={"mailto:" + contactEmail}>{contactEmail}</a>.
          </p>
        </div>
      ) : (
        <div className="booking-launch">
          <div className="booking-story">
            <h1>Franchise waitlist</h1>
            <p>
              Franchise booking, buying, selling and brand accounts are coming
              later. Join the waitlist for the feature you’re interested in.
            </p>
            <p>
              Questions? Email{" "}
              <a href={"mailto:" + contactEmail}>{contactEmail}</a>.
            </p>
          </div>
          <IntakeForm
            enabled={acceptsPublicWrites}
            initial={initial}
            type="waitlist"
          />
        </div>
      )}
    </div>
  );
}
