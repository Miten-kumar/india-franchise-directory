import { OfflineRegistration } from "@/components/offline-registration";
import type { Metadata } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";
import { Header, Logo } from "@/components/header";
import { siteUrl } from "@/lib/catalog";
import Link from "next/link";
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  appleWebApp: { capable: true, title: "FranchiseDekho" },
  icons: { apple: "/app-icon-192.png" },
  applicationName: "FranchiseDekho",
  title: {
    default: "FranchiseDekho — Discover franchises in India",
    template: "%s | FranchiseDekho",
  },
  description:
    "Explore and compare national and regional franchise brands across India, with first-party sources, model costs and territory information.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" data-scroll-behavior="smooth">
      <body>
        <a href="#content" className="skip">
          Skip to content
        </a>
        <Header />
        <OfflineRegistration />
        <main id="content">{children}</main>
        <footer>
          <div className="container foot-inner">
            <div className="foot-brand">
              <Logo />
              <p>
                Independent franchise research for India. Every published
                profile names the sources checked and the date they were read.
              </p>
            </div>
            <nav className="foot-col" aria-label="Explore">
              <h2>Explore</h2>
              <Link href="/directory">Franchise directory</Link>
              <Link href="/compare">Compare brands</Link>
              <Link href="/calculators">Investment calculator</Link>
              <Link href="/#categories">Categories</Link>
            </nav>
            <nav className="foot-col" aria-label="For brands">
              <h2>For brands</h2>
              <Link href="/booking?interest=list">Add your brand</Link>
              <Link href="/booking">Booking waitlist</Link>
              <Link href="/owner">Brand owner portal</Link>
              <Link href="/contact?topic=correction">Report a correction</Link>
            </nav>
            <nav className="foot-col" aria-label="Company">
              <h2>Company</h2>
              <Link href="/about">About</Link>
              <Link href="/contact">Contact</Link>
              <Link href="/privacy">Privacy</Link>
              <Link href="/admin">Admin dashboard</Link>
            </nav>
          </div>
          <div className="container foot-note">
            <span>
              © {new Date().getFullYear()} FranchiseDekho. Listings are
              editorial and cannot be bought.
            </span>
            <span>Figures are those documented by the cited sources.</span>
            <span>
              Scene and category artwork is illustrative, not photographs of any
              listed brand.
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}
