"use client";
import { useActionState, useRef, useState } from "react";
import {
  Building2,
  CircleCheck,
  ImagePlus,
  IndianRupee,
  MessageSquare,
  Upload,
  User,
} from "lucide-react";
import Link from "next/link";
import { submitBrandListing } from "@/app/contact/actions";
import { categories } from "@/lib/catalog";

function ImageField({
  name,
  label,
  hint,
}: {
  name: string;
  label: string;
  hint: string;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  return (
    <label className="upload-box" htmlFor={name}>
      <input
        ref={input}
        id={name}
        name={name}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) {
            setPreview(null);
            setFileName(null);
            return;
          }
          setFileName(file.name);
          setPreview(URL.createObjectURL(file));
        }}
      />
      <span className="upload-preview" aria-hidden="true">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" />
        ) : (
          <ImagePlus size={22} />
        )}
      </span>
      <span className="upload-copy">
        <strong>{fileName ?? label}</strong>
        <small>{fileName ? "Click to change" : hint}</small>
      </span>
      <Upload size={16} className="upload-icon" aria-hidden="true" />
    </label>
  );
}

export function BrandListingForm({ enabled }: { enabled: boolean }) {
  const [result, action, pending] = useActionState(submitBrandListing, {});
  if (result.success)
    return (
      <div className="panel brand-listing-done stack" role="status">
        <CircleCheck className="waitlist-symbol" size={32} />
        <h2>{result.success}</h2>
        <p>
          The FranchiseDekho editorial team will review it and follow up by
          email, including how the listing gets verified.
        </p>
        <Link className="btn secondary" href="/directory">
          Browse franchises
        </Link>
      </div>
    );
  return (
    <form action={action} className="brand-listing-form stack" encType="multipart/form-data">
      <section className="panel form-section">
        <header className="form-section-head">
          <span className="form-section-icon">
            <User size={18} aria-hidden="true" />
          </span>
          <div>
            <h3>Your details</h3>
            <p className="subtle">So we can reach you about this listing.</p>
          </div>
        </header>
        <div className="fields">
          <label className="field">
            Your name
            <input name="name" maxLength={160} autoComplete="name" required />
          </label>
          <label className="field">
            Your email address
            <input
              name="email"
              type="email"
              maxLength={254}
              autoComplete="email"
              required
            />
          </label>
          <label className="field">
            Phone (optional)
            <input name="phone" type="tel" autoComplete="tel" maxLength={25} />
          </label>
        </div>
      </section>

      <section className="panel form-section">
        <header className="form-section-head">
          <span className="form-section-icon">
            <Building2 size={18} aria-hidden="true" />
          </span>
          <div>
            <h3>Brand details</h3>
            <p className="subtle">What the franchise is and where it started.</p>
          </div>
        </header>
        <div className="fields">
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
          <label className="field">
            Origin city (optional)
            <input name="originCity" maxLength={120} />
          </label>
          <label className="field">
            Origin state (optional)
            <input name="originState" maxLength={120} />
          </label>
          <label className="field">
            Existing outlets in India (optional)
            <input name="outletsCount" type="number" min={0} max={1000000} />
          </label>
        </div>
      </section>

      <section className="panel form-section">
        <header className="form-section-head">
          <span className="form-section-icon">
            <IndianRupee size={18} aria-hidden="true" />
          </span>
          <div>
            <h3>Investment &amp; operations</h3>
            <p className="subtle">Leave any field blank if it isn’t fixed yet.</p>
          </div>
        </header>
        <div className="fields">
          <label className="field">
            Minimum investment (₹)
            <input name="minInvestment" type="number" min={0} max={100000000000} />
          </label>
          <label className="field">
            Maximum investment (₹)
            <input name="maxInvestment" type="number" min={0} max={100000000000} />
          </label>
          <label className="field">
            Franchise fee (₹)
            <input name="franchiseFee" type="number" min={0} max={100000000000} />
          </label>
          <label className="field">
            Area required
            <input name="area" placeholder="e.g. 200–500 sq ft" maxLength={120} />
          </label>
        </div>
      </section>

      <section className="panel form-section form-section--wide">
        <header className="form-section-head">
          <span className="form-section-icon">
            <ImagePlus size={18} aria-hidden="true" />
          </span>
          <div>
            <h3>Logo &amp; photo</h3>
            <p className="subtle">Both optional, but listings with images stand out.</p>
          </div>
        </header>
        <div className="upload-grid">
          <ImageField name="logo" label="Brand logo" hint="PNG, JPEG or WEBP, under 1.5 MB" />
          <ImageField
            name="cover"
            label="Brand or store photo"
            hint="A photo the brand is happy to show publicly, under 1.5 MB"
          />
        </div>
      </section>

      <section className="panel form-section form-section--wide">
        <header className="form-section-head">
          <span className="form-section-icon">
            <MessageSquare size={18} aria-hidden="true" />
          </span>
          <div>
            <h3>Anything else?</h3>
            <p className="subtle">Optional — tell us about the opportunity.</p>
          </div>
        </header>
        <label className="field">
          <textarea
            name="message"
            maxLength={2000}
            rows={4}
            placeholder="What makes this franchise worth listing?"
          />
        </label>
      </section>

      <label className="form-trap" aria-hidden="true">
        Leave blank
        <input name="company_website" tabIndex={-1} autoComplete="off" />
      </label>

      <div className="brand-listing-submit panel">
        <p className="subtle">
          Submitting this sends it to our editorial team for review. It does
          not publish or verify anything by itself.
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
      </div>
    </form>
  );
}
