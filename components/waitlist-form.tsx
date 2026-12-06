"use client";
import { useActionState } from "react";
import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { joinInterest, sendEnquiry } from "@/app/contact/actions";
import { contactTopics, waitlistTopics } from "@/lib/intake";

export function IntakeForm({
  enabled,
  initial,
  type,
}: {
  enabled: boolean;
  initial: string;
  type: "waitlist" | "contact";
}) {
  const waitlist = type === "waitlist";
  const [result, action, pending] = useActionState(
    waitlist ? joinInterest : sendEnquiry,
    {},
  );
  const topics = waitlist ? waitlistTopics : contactTopics;
  if (result.success)
    return (
      <div className="waitlist-signup stack" role="status">
        <CircleCheck className="waitlist-symbol" size={28} />
        <h2>{result.success}</h2>
        <p>
          {waitlist
            ? "We’ll use your email to let you know when this feature opens."
            : "The FranchiseDekho team can review it from the editorial inbox."}
        </p>
        <Link className="btn secondary" href="/directory">
          Browse franchises
        </Link>
      </div>
    );
  return (
    <form action={action} className="waitlist-signup stack">
      <h2>{waitlist ? "Register your interest" : "Send an enquiry"}</h2>
      <label className="field">
        Name
        <input name="name" maxLength={160} autoComplete="name" required />
      </label>
      <label className="field">
        Email address
        <input
          name="email"
          type="email"
          maxLength={254}
          autoComplete="email"
          required
        />
      </label>
      <label className="field">
        {waitlist ? "I’m interested in" : "Topic"}
        <select name="category" defaultValue={initial} required>
          {Object.entries(topics).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {waitlist ? (
        <>
          <label className="field">
            Phone (optional)
            <input name="phone" type="tel" autoComplete="tel" maxLength={25} />
          </label>
          <label className="field">
            Brand name (if applicable)
            <input name="brand" maxLength={160} />
          </label>
          <label className="field">
            Preferred city (optional)
            <input name="city" maxLength={120} />
          </label>
          <label className="field">
            Investment budget in rupees (if applicable)
            <input name="budget" type="number" min={0} max={100000000000} />
          </label>
          <label className="field">
            Why are you joining? (optional)
            <textarea name="reason" maxLength={1000} rows={3} />
          </label>
        </>
      ) : (
        <label className="field">
          Message
          <textarea
            name="message"
            minLength={10}
            maxLength={4000}
            rows={6}
            required
          />
        </label>
      )}
      <label className="form-trap" aria-hidden="true">
        Leave blank
        <input name="company_website" tabIndex={-1} autoComplete="off" />
      </label>
      <p className="subtle">
        {waitlist
          ? "Your details are used to follow up on this waitlist."
          : "Your details are used to review this enquiry and reply."}
      </p>
      {result.error && (
        <p className="notice error" role="alert">
          {result.error}
        </p>
      )}
      {!enabled && (
        <p className="notice">
          Online submissions are temporarily unavailable.
        </p>
      )}
      <button className="btn" disabled={!enabled || pending}>
        {pending ? "Saving…" : waitlist ? "Join the waitlist" : "Send enquiry"}
      </button>
    </form>
  );
}
