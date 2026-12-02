import type { Metadata } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/manrope";
import "./globals.css";
import { Header, Logo } from "@/components/header";
import { siteUrl } from "@/lib/catalog";
import Link from "next/link";
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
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
        <main id="content">{children}</main>
        <footer>
          <div className="container foot-inner">
            <Logo />
            <span>Add your franchise · Coming soon.</span>
            <Link href="/booking">Booking waitlist</Link>
            <Link href="/admin">Admin dashboard</Link>
          </div>
        </footer>
      </body>
    </html>
  );
}
