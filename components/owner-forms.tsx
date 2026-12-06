"use client";
import { useActionState } from "react";
import {
  reviewRequest,
  signIn,
  submitClaim,
  submitUpdate,
  uploadLogo,
} from "@/app/owner/actions";
import type { FormResult } from "@/app/actions";

function Feedback({ result }: { result: FormResult }) {
  return (
    <>
      {result.error && (
        <p className="notice error" role="alert">
          {result.error}
        </p>
      )}
      {result.success && (
        <p className="notice" role="status">
          {result.success}
        </p>
      )}
    </>
  );
}
export function OwnerLogin() {
  const [result, action, pending] = useActionState(signIn, {});
  return (
    <form action={action} className="panel stack reading-width">
      <label className="field">
        Email
        <input name="email" type="email" autoComplete="username" required />
      </label>
      <label className="field">
        Password
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </label>
      <Feedback result={result} />
      <button className="btn" disabled={pending}>
        Sign in
      </button>
    </form>
  );
}
export function ClaimForm() {
  const [result, action, pending] = useActionState(submitClaim, {});
  return (
    <form action={action} className="panel stack">
      <h2>Request verification for a brand</h2>
      <label className="field">
        Brand profile URL suffix
        <input name="slug" maxLength={100} required />
      </label>
      <label className="field">
        Registered legal name
        <input name="legal" maxLength={200} required />
      </label>
      <label className="field">
        Evidence of authority
        <textarea name="evidence" minLength={10} maxLength={3000} required />
      </label>
      <Feedback result={result} />
      <button className="btn" disabled={pending}>
        Submit claim
      </button>
    </form>
  );
}
export function OwnerUpdateForm({
  brands,
}: {
  brands: { brand_slug: string }[];
}) {
  const [result, action, pending] = useActionState(submitUpdate, {});
  return (
    <form action={action} className="panel stack">
      <h2>Propose a profile change</h2>
      <label className="field">
        Brand
        <select name="slug" required>
          {brands.map(({ brand_slug }) => (
            <option key={brand_slug}>{brand_slug}</option>
          ))}
        </select>
      </label>
      <label className="field">
        Field
        <select name="field">
          {Object.entries({
            description: "Description",
            investment: "Investment and fees",
            models: "Operating models",
            outlets: "Outlet details",
            territories: "Territories",
            contact: "Official contacts",
            application: "Application link",
            logo: "Logo source",
            support: "Training and support",
          }).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Proposed change
        <textarea name="proposed" minLength={5} maxLength={4000} required />
      </label>
      <label className="field">
        Official evidence URL
        <input name="evidence" type="url" maxLength={1000} required />
      </label>
      <Feedback result={result} />
      <button className="btn" disabled={pending}>
        Submit for review
      </button>
    </form>
  );
}
export function ReviewOwnerForm({
  id,
  kind,
}: {
  id: string;
  kind: "claim" | "update";
}) {
  const [result, action, pending] = useActionState(reviewRequest, {});
  return (
    <form action={action} className="stack top-space">
      <input type="hidden" name="id" value={id} />
      <input name="kind" type="hidden" value={kind} />
      <label className="field">
        Decision note
        <textarea name="note" minLength={10} maxLength={3000} required />
      </label>
      {kind === "claim" && (
        <label className="field">
          Verified authority source for approval
          <input name="source" type="url" maxLength={1000} />
        </label>
      )}
      <Feedback result={result} />
      <div className="row">
        <button
          className="btn"
          name="decision"
          value="approve"
          disabled={pending}
        >
          Approve
        </button>
        <button
          className="btn secondary"
          name="decision"
          value="decline"
          disabled={pending}
        >
          Decline
        </button>
      </div>
    </form>
  );
}

export function OwnerLogoForm({
  brands,
}: {
  brands: { brand_slug: string }[];
}) {
  const [result, action, pending] = useActionState(uploadLogo, {});
  return (
    <form action={action} className="panel stack">
      <h2>Submit an authorized logo</h2>
      <label className="field">
        Brand
        <select name="slug" required>
          {brands.map(({ brand_slug }) => (
            <option key={brand_slug}>{brand_slug}</option>
          ))}
        </select>
      </label>
      <label className="field">
        Logo file (PNG, JPG or WebP, up to 512 KB)
        <input
          type="file"
          name="file"
          accept="image/png,image/jpeg,image/webp"
          required
        />
      </label>
      <label className="field">
        Source confirming authorization
        <input type="url" name="evidence" maxLength={1000} required />
      </label>
      <label className="field">
        Authorization and use details
        <textarea name="proposed" minLength={10} maxLength={4000} required />
      </label>
      <Feedback result={result} />
      <button className="btn" disabled={pending}>
        Submit logo for review
      </button>
    </form>
  );
}
