import Link from "next/link";
import { CalendarClock } from "lucide-react";
export function BookingCard({ compact = false }: { compact?: boolean }) {
  return (
    <section
      className={"booking-card" + (compact ? " compact" : "")}
      aria-label="Franchise booking waitlist"
    >
      <span className="booking-icon">
        <CalendarClock size={26} />
      </span>
      <div className="booking-copy">
        <h2>Franchise booking is coming soon</h2>
        <p>Join the waitlist to hear when bookings open.</p>
      </div>
      <Link className="btn" href="/booking">
        Join the waitlist
      </Link>
    </section>
  );
}
