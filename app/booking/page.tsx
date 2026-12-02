import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { WaitlistForm } from "@/components/waitlist-form";
import { connected } from "@/lib/db";
export const metadata: Metadata = {
  title: "Franchise booking waitlist",
  description:
    "Join FranchiseDekho’s waitlist to hear when franchise booking becomes available in India.",
  alternates: { canonical: "/booking" },
};
export default function Page() {
  return (
    <div className="container page booking-page">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link href="/">Discover</Link>
        <span>/</span> Franchise booking
      </nav>
      <div className="booking-launch">
        <div className="booking-story">
          <span className="booking-status">
            <CalendarClock size={16} />
            Coming soon
          </span>
          <h1>Franchise booking</h1>
          <p>
            We’re building a way to book through FranchiseDekho. Leave your email
            to hear when it’s ready.
          </p>
        </div>
        <WaitlistForm enabled={connected} />
      </div>
    </div>
  );
}
