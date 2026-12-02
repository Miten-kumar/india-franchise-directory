"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { Bell, CircleCheck, Mail } from "lucide-react";
import { joinWaitlist } from "@/app/booking/action";
export function WaitlistForm({ enabled }: { enabled: boolean }) {
  const [result, action, pending] = useActionState(joinWaitlist, {});
  const [email, setEmail] = useState("");
  if (result.success)
    return (
      <div className="waitlist-signup stack" role="status">
        <CircleCheck className="waitlist-symbol" size={32} />
        <h2>{result.success}</h2>
        <p>You can keep exploring brands while we prepare for launch.</p>
        <Link className="btn secondary" href="/directory">
          Browse franchises
        </Link>
      </div>
    );
  return (
    <form action={action} className="waitlist-signup stack">
      <Bell className="waitlist-symbol" size={26} />
      <h2>Join the booking waitlist</h2>
      <label className="field">
        Email address
        <span className="email-field">
          <Mail size={17} />
          <input
            required
            type="email"
            autoComplete="email"
            maxLength={254}
            name="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </span>
      </label>
      <p className="subtle">
        Sign up for an email when franchise booking opens.
      </p>
      {result.error && (
        <p className="notice error" role="alert">
          {result.error}
        </p>
      )}
      {!enabled && (
        <p className="notice">
          Signups are temporarily unavailable. Please check back soon.
        </p>
      )}
      <button disabled={!enabled || pending} className="btn">
        {pending ? "Joining…" : "Join the waitlist"}
      </button>
    </form>
  );
}
