"use client";
import { Dropdown } from "./dropdown";
import { useActionState, useState } from "react";
import { Copy, Check } from "lucide-react";
import {
  login,
  submitReview,
  importDrafts,
  moderate,
  type FormResult,
} from "@/app/actions";
import type { Review } from "@/lib/catalog";
export function Feedback({ result }: { result: FormResult }) {
  return result.error ? (
    <div className="notice error" role="alert">
      {result.error}
    </div>
  ) : result.success ? (
    <div className="notice" role="status">
      {result.success}
    </div>
  ) : null;
}
export function CopyLink({ slug }: { slug: string }) {
  const [msg, set] = useState("");
  return (
    <button
      type="button"
      className="btn secondary"
      onClick={async () => {
        const link = new URL("/brands/" + slug, window.location.origin).href;
        try {
          await navigator.clipboard.writeText(link);
          set("Copied");
        } catch {
          set(link);
        }
      }}
    >
      {msg === "Copied" ? <Check size={15} /> : <Copy size={15} />}{" "}
      {msg || "Copy public link"}
    </button>
  );
}
export function Login() {
  const [state, act, pending] = useActionState(login, {});
  return (
    <form action={act} className="panel stack form-page">
      <label className="field">
        Email
        <input type="email" name="email" required autoComplete="username" />
      </label>
      <label className="field">
        Password
        <input
          type="password"
          name="password"
          required
          autoComplete="current-password"
        />
      </label>
      <Feedback result={state} />
      <button disabled={pending} className="btn">
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
export function ReviewForm({
  slug,
  revision,
  enabled,
}: {
  slug: string;
  revision: number;
  enabled: boolean;
}) {
  const [state, act, pending] = useActionState(submitReview, {});
  if (state.success) return <Feedback result={state} />;
  return (
    <form className="panel stack form-page" action={act}>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="revision" value={revision} />
      <Dropdown
        label="Type of review"
        name="kind"
        options={[
          { value: "confirm", label: "Confirm profile details" },
          { value: "correction", label: "Suggest a correction" },
          { value: "removal", label: "Request removal" },
        ]}
      />
      <div className="fields">
        <label className="field">
          Your name
          <input required maxLength={160} name="name" autoComplete="name" />
        </label>
        <label className="field">
          Role at the brand
          <input required name="role" maxLength={160} />
        </label>
      </div>
      <label className="field">
        Work email
        <input
          required
          type="email"
          name="email"
          maxLength={254}
          autoComplete="email"
        />
      </label>
      <label className="field">
        Details
        <textarea
          required
          minLength={5}
          maxLength={4000}
          rows={5}
          name="message"
          placeholder="Identify the claims you confirm, the corrections needed, or the reason for removal."
        />
      </label>
      <p className="subtle">
        Your contact details are visible only to the editorial team.
      </p>
      {!enabled && (
        <div className="notice">
          Review submissions require a connected Supabase project. This
          catalogue is currently read-only.
        </div>
      )}
      <Feedback result={state} />
      <button disabled={pending || !enabled} className="btn">
        {pending ? "Submitting…" : "Submit review"}
      </button>
    </form>
  );
}
export function ImportForm() {
  const [state, act, pending] = useActionState(importDrafts, {});
  return (
    <form className="panel stack" action={act}>
      <a className="inline-link" download href="/draft-template.csv">
        Download CSV template
      </a>
      <label className="field">
        CSV file
        <input name="file" type="file" accept=".csv,text/csv" />
      </label>
      <label className="field">
        Or paste CSV
        <textarea rows={6} name="csv" className="code-field" />
      </label>
      <p className="subtle">
        Invalid rows and duplicates are reported before import. Valid imports
        enter the draft queue.
      </p>
      <Feedback result={state} />
      <button className="btn" disabled={pending}>
        {pending ? "Validating…" : "Validate and import drafts"}
      </button>
    </form>
  );
}
export function ModerateForm({ review: r }: { review: Review }) {
  const [state, act, pending] = useActionState(moderate, {});
  const [decision, set] = useState("resolve");
  return (
    <form action={act} className="stack">
      <input type="hidden" name="id" value={r.id} />
      <Dropdown
        label="Decision"
        name="decision"
        value={decision}
        onChange={set}
        options={[
          { value: "resolve", label: "Mark resolved" },
          { value: "dismiss", label: "Dismiss" },
          ...(r.kind === "confirm"
            ? [{ value: "verify", label: "Record authorised confirmation" }]
            : []),
        ]}
      />
      {decision === "verify" && (
        <>
          <label className="field">
            How did you verify the representative’s authority?
            <textarea required minLength={5} name="note" />
          </label>
          <label className="field">
            Confirmed claims shown publicly
            <textarea required minLength={5} name="scope" />
          </label>
          <label className="field">
            Date confirmed
            <input
              required
              name="date"
              type="date"
              max={new Date().toISOString().slice(0, 10)}
            />
          </label>
        </>
      )}
      <Feedback result={state} />
      <button disabled={pending} className="btn">
        Save decision
      </button>
    </form>
  );
}
