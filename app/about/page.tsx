import Link from "next/link";
import { catalogueSummary } from "@/lib/public-dashboard";
export const metadata = {
  title: "About FranchiseDekho",
  description:
    "How FranchiseDekho researches franchise opportunities across India and presents evidence for independent comparison.",
  alternates: { canonical: "/about" },
};
export const dynamic = "force-dynamic";
export default async function About() {
  const { published, states, cities } = await catalogueSummary();
  const format = new Intl.NumberFormat("en-IN");
  return (
    <div className="container page">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link href="/">Discover</Link>
        <span>/</span> About
      </nav>
      <h1>About FranchiseDekho</h1>
      <p className="page-intro">
        We want entrepreneurs across India to have access to independent
        franchise research, including opportunities from smaller cities and
        regional businesses.
      </p>
      <div className="stack reading-width">
        <section className="panel">
          <h2>Find a franchise that fits</h2>
          <p>
            Explore {format.format(published)} published brands and documented
            coverage across {format.format(cities)} cities in{" "}
            {format.format(states)} states and union territories. Start with
            your budget, location and business interests, then compare the
            investment and operating requirements of up to three brands.
          </p>
          <Link className="inline-link" href="/directory">
            Browse the directory
          </Link>
        </section>
        <section className="panel">
          <h2>Read the evidence</h2>
          <p>
            Profiles link to their checked sources and give the check dates. We
            use official programme pages, brand disclosures and filings wherever
            available. Missing costs and terms appear as “Not documented.”
            Existing outlets and territories open to new enquiries are recorded
            separately.
          </p>
        </section>
        <section className="panel">
          <h2>Independent listings</h2>
          <p>
            Organic listings are free. Payment cannot change a verification
            status or organic ranking. Readers and brand representatives can
            send corrections with supporting evidence for editorial review.
          </p>
          <Link className="inline-link" href="/contact?topic=correction">
            Send a correction
          </Link>
        </section>
      </div>
    </div>
  );
}
