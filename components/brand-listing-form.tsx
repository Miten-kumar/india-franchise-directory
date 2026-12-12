"use client";
import { useActionState } from "react";
import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { submitBrandListing } from "@/app/contact/actions";
import { categories } from "@/lib/catalog";

export function BrandListingForm({ enabled }: { enabled: boolean }) {
  const [result, action, pending] = useActionState(submitBrandListing, {});
  if (result.success)
    return (
      <div className="waitlist-signup stack" role="status">
        <CircleCheck className="waitlist-symbol" size={28} />
        <h2>{result.success}</h2>
        <p>The FranchiseDekho editorial team will review it and follow up by email.</p>
        <Link className="btn secondary" href="/directory">
          Browse franchises
        </Link>
      </div>
    );
  return (
    <form action={action} className="waitlist-signup stack" encType="multipart/form-data">
      <h2>Add your brand</h2>
      <label className="field">
        Your name
        <input name="name" maxLength={160} autoComplete="name" required />
      </label>
      <label className="field">
        Your email address
        <input name="email" type="email" maxLength={254} autoComplete="email" required />
      </label>
      <label className="field">
        Phone (optional)
        <input name="phone" type="tel" autoComplete="tel" maxLength={25} />
      </label>
      <label className="field">
        Brand name
        <input name="brand" maxLength={160} required />
      </label>
      <label className="field">
        Brand website
        <input name="website" type="url" placeholder="https://" maxLength={300} />
      </label>
      <label className="field">
        Category
        <select name="category" defaultValue="" required>
          <option value="" disabled>
            Choose a category
          </option>
          {categories.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <label className="field">
          Origin city (optional)
          <input name="originCity" maxLength={120} />
        </label>
        <label className="field">
          Origin state (optional)
          <input name="originState" maxLength={120} />
        </label>
      </div>
      <div className="row">
        <label className="field">
          Minimum investment in rupees
          <input name="minInvestment" type="number" min={0} max={100000000000} />
        </label>
        <label className="field">
          Maximum investment in rupees
          <input name="maxInvestment" type="number" min={0} max={100000000000} />
        </label>
      </div>
      <div className="row">
        <label className="field">
          Franchise fee in rupees (optional)
          <input name="franchiseFee" type="number" min={0} max={100000000000} />
        </label>
        <label className="field">
          Area required (optional)
          <input name="area" placeholder="e.g. 200–500 sq ft" maxLength={120} />
        </label>
      </div>
      <label className="field">
        Existing outlets in India (optional)
        <input name="outletsCount" type="number" min={0} max={1000000} />
      </label>
      <label className="field">
        Brand logo (optional)
        <input name="logo" type="file" accept="image/png,image/jpeg,image/webp" />
        <small className="subtle">PNG, JPEG or WEBP, under 1.5 MB.</small>
      </label>
      <label className="field">
        Brand or store photo (optional)
        <input name="cover" type="file" accept="image/png,image/jpeg,image/webp" />
        <small className="subtle">
          A photo the brand is happy to show on its directory card, under 1.5 MB.
        </small>
      </label>
      <label className="field">
        Tell us about the franchise opportunity (optional)
        <textarea name="message" maxLength={2000} rows={4} />
      </label>
      <label className="form-trap" aria-hidden="true">
        Leave blank
        <input name="company_website" tabIndex={-1} autoComplete="off" />
      </label>
      <p className="subtle">
        Submitting this sends it to our editorial team for review. It does not
        publish or verify anything by itself — we follow up by email with next
        steps, including how the listing gets verified.
      </p>
      {result.error && (
        <p className="notice error" role="alert">
          {result.error}
        </p>
      )}
      {!enabled && (
        <p className="notice">Online submissions are temporarily unavailable.</p>
      )}
      <button className="btn" disabled={!enabled || pending}>
        {pending ? "Saving…" : "Submit for review"}
      </button>
    </form>
  );
}
