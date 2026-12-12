"use client";
import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Building2,
  CircleAlert,
  CircleCheck,
  ImagePlus,
  IndianRupee,
  Loader2,
  MessageSquare,
  Upload,
  User,
} from "lucide-react";
import Link from "next/link";
import { submitBrandListing } from "@/app/contact/actions";
import { categories } from "@/lib/catalog";
import { submissionImageMaxBytes, submissionImageTypes } from "@/lib/intake";

type Errors = Record<string, string>;
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const requiredMessages: Record<string, string> = {
  name: "Please enter your name.",
  email: "Please enter your email address.",
  brand: "Please enter the brand name.",
  category: "Please choose a category.",
};

/** Mirrors the server's brandListingSchema so people see problems before submitting. */
function check(el: Control, form: HTMLFormElement): string | null {
  const value = el.value.trim();
  if (el.type === "file") {
    const file = (el as HTMLInputElement).files?.[0];
    if (!file) return null;
    if (!submissionImageTypes.includes(file.type))
      return "Use a PNG, JPEG or WEBP image.";
    if (file.size > submissionImageMaxBytes)
      return "This image is over 1.5 MB. Please pick a smaller one.";
    return null;
  }
  if (!value) return requiredMessages[el.name] ?? null;
  switch (el.name) {
    case "email":
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
        ? null
        : "Enter a valid email, like name@yourbrand.com.";
    case "phone":
      return /^\+?[0-9 ()-]{7,24}$/.test(value)
        ? null
        : "Enter a valid phone number, like +91 98765 43210.";
    case "website":
      return /^https?:\/\/\S+\.\S+/.test(value)
        ? null
        : "Enter a full web address, like https://yourbrand.com.";
    case "minInvestment":
    case "franchiseFee":
      return /^\d{1,12}$/.test(value) ? null : "Enter an amount in rupees.";
    case "maxInvestment": {
      if (!/^\d{1,12}$/.test(value)) return "Enter an amount in rupees.";
      const min = (form.elements.namedItem("minInvestment") as HTMLInputElement)
        ?.value;
      return min && Number(value) < Number(min)
        ? "Maximum should be at least the minimum investment."
        : null;
    }
    case "outletsCount":
      return /^\d{1,7}$/.test(value) ? null : "Enter a whole number.";
    default:
      return null;
  }
}

function formatRupees(raw: string) {
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n === 0) return null;
  const exact = "₹" + n.toLocaleString("en-IN");
  const trim = (x: number) => String(Math.round(x * 100) / 100);
  if (n >= 1e7) return `${exact} · ${trim(n / 1e7)} crore`;
  if (n >= 1e5) return `${exact} · ${trim(n / 1e5)} lakh`;
  return exact;
}

function formatSize(bytes: number) {
  return bytes >= 1024 * 1024
    ? (bytes / 1024 / 1024).toFixed(1) + " MB"
    : Math.max(1, Math.round(bytes / 1024)) + " KB";
}

function Field({
  id,
  label,
  required,
  error,
  help,
  span,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  help?: ReactNode;
  span?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={"lf-field" + (span ? " lf-span" : "")}>
      <label className="lf-label" htmlFor={id}>
        <span>
          {label}
          {required && (
            <span className="lf-req" aria-hidden="true">
              {" "}*
            </span>
          )}
        </span>
        {!required && <span className="lf-opt">Optional</span>}
      </label>
      {children}
      {error ? (
        <p className="lf-error" id={id + "-error"}>
          <CircleAlert size={14} aria-hidden="true" />
          {error}
        </p>
      ) : (
        help && (
          <p className="lf-help" id={id + "-help"}>
            {help}
          </p>
        )
      )}
    </div>
  );
}

function MoneyInput({
  name,
  placeholder,
  invalid,
  onValue,
  ...rest
}: {
  name: string;
  placeholder: string;
  invalid: boolean;
  onValue: (raw: string) => void;
  onBlur: (e: React.FocusEvent<HTMLInputElement>) => void;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <div className="lf-control">
      <span className="lf-prefix" aria-hidden="true">
        ₹
      </span>
      <input
        id={name}
        name={name}
        className="lf-input has-prefix"
        inputMode="numeric"
        autoComplete="off"
        maxLength={12}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        aria-describedby={name + (invalid ? "-error" : "-help")}
        onInput={(e) => {
          const el = e.currentTarget;
          const digits = el.value.replace(/\D/g, "");
          if (digits !== el.value) el.value = digits;
          onValue(digits);
        }}
        {...rest}
      />
    </div>
  );
}

function ImageField({
  name,
  label,
  hint,
  wide,
  error,
  onPicked,
}: {
  name: string;
  label: string;
  hint: string;
  wide?: boolean;
  error?: string;
  onPicked: (input: HTMLInputElement) => void;
}) {
  const [file, setFile] = useState<{ url: string; name: string; size: number } | null>(
    null,
  );
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    if (file) URL.revokeObjectURL(file.url);
  }, [file]);

  function sync(el: HTMLInputElement) {
    const picked = el.files?.[0];
    onPicked(el);
    if (
      !picked ||
      !submissionImageTypes.includes(picked.type) ||
      picked.size > submissionImageMaxBytes
    ) {
      if (picked) el.value = "";
      setFile(null);
      return;
    }
    setFile({ url: URL.createObjectURL(picked), name: picked.name, size: picked.size });
  }

  function clear() {
    if (!input.current) return;
    input.current.value = "";
    setFile(null);
    onPicked(input.current);
  }

  return (
    <div className="lf-field">
      <span className="lf-label">
        <span>{label}</span>
        <span className="lf-opt">Optional</span>
      </span>
      <div
        className={
          "lf-drop" +
          (dragging ? " is-drag" : "") +
          (file ? " is-filled" : "") +
          (error ? " is-invalid" : "")
        }
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const dropped = e.dataTransfer.files?.[0];
          if (!dropped || !input.current) return;
          const transfer = new DataTransfer();
          transfer.items.add(dropped);
          input.current.files = transfer.files;
          sync(input.current);
        }}
      >
        <input
          ref={input}
          id={name}
          name={name}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? name + "-error" : undefined}
          onChange={(e) => sync(e.currentTarget)}
        />
        {file ? (
          <div className="lf-file">
            <span className={"lf-thumb" + (wide ? " is-wide" : "")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={file.url} alt={label + " preview"} />
            </span>
            <span className="lf-file-meta">
              <strong title={file.name}>{file.name}</strong>
              <small>{formatSize(file.size)}</small>
              <span className="lf-file-actions">
                <label htmlFor={name} className="lf-mini">
                  Change
                </label>
                <button type="button" className="lf-mini danger" onClick={clear}>
                  Remove
                </button>
              </span>
            </span>
          </div>
        ) : (
          <label htmlFor={name} className="lf-drop-target">
            <span className="lf-drop-icon" aria-hidden="true">
              <Upload size={20} />
            </span>
            <span className="lf-drop-title">
              Drag &amp; drop or <u>browse</u>
            </span>
            <span className="lf-drop-hint">{hint}</span>
          </label>
        )}
      </div>
      {error && (
        <p className="lf-error" id={name + "-error"}>
          <CircleAlert size={14} aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}

function Section({
  step,
  icon,
  title,
  subtitle,
  children,
}: {
  step: number;
  icon: ReactNode;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  const headingId = "lf-section-" + step;
  return (
    <section className="lf-section" aria-labelledby={headingId}>
      <header className="lf-head">
        <span className="lf-step" aria-hidden="true">
          {icon}
        </span>
        <div>
          <p className="lf-kicker">Step {step} of 5</p>
          <h2 id={headingId}>{title}</h2>
          <p>{subtitle}</p>
        </div>
      </header>
      {children}
    </section>
  );
}

export function BrandListingForm({ enabled }: { enabled: boolean }) {
  const [result, action, pending] = useActionState(submitBrandListing, {});
  const [errors, setErrors] = useState<Errors>({});
  const [money, setMoney] = useState<Record<string, string>>({});
  const [messageLength, setMessageLength] = useState(0);

  function revalidate(el: Control, force = false) {
    const form = el.form;
    if (!form) return;
    const message = check(el, form);
    const max = form.elements.namedItem("maxInvestment") as Control;
    const maxMessage = el.name === "minInvestment" ? check(max, form) : null;
    setErrors((prev) => {
      const next = { ...prev };
      if (force || prev[el.name]) {
        if (message) next[el.name] = message;
        else delete next[el.name];
      }
      // Changing the minimum can resolve the "max below min" error.
      if (el.name === "minInvestment" && prev.maxInvestment) {
        if (maxMessage) next.maxInvestment = maxMessage;
        else delete next.maxInvestment;
      }
      return next;
    });
  }

  // Blur validates; typing only clears or updates an error already shown.
  const blur = (e: React.FocusEvent<Control>) => revalidate(e.currentTarget, true);
  const change = (e: React.ChangeEvent<Control>) => revalidate(e.currentTarget);
  const a11y = (name: string, help = false) => ({
    id: name,
    name,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name]
      ? name + "-error"
      : help
        ? name + "-help"
        : undefined,
    onBlur: blur,
    onChange: change,
  });

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    // Submitting through a transition keeps everything typed if the server
    // returns an error, instead of React resetting the form.
    e.preventDefault();
    const form = e.currentTarget;
    const next: Errors = {};
    let first: Control | null = null;
    for (const el of Array.from(form.elements) as Control[]) {
      if (!el.name || el.name === "company_website") continue;
      const message = check(el, form);
      if (message) {
        next[el.name] = message;
        first ??= el;
      }
    }
    setErrors(next);
    if (first) {
      const target =
        first.type === "file" ? (first.closest(".lf-field") as HTMLElement) : first;
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      first.focus({ preventScroll: true });
      return;
    }
    const data = new FormData(form);
    startTransition(() => action(data));
  }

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

  const errorCount = Object.keys(errors).length;

  return (
    <form
      action={action}
      onSubmit={onSubmit}
      noValidate
      className="listing-form"
    >
      <Section
        step={1}
        icon={<User size={18} />}
        title="Your details"
        subtitle="So our team can reach you about this listing."
      >
        <div className="lf-grid">
          <Field id="name" label="Your name" required error={errors.name}>
            <input
              {...a11y("name")}
              className="lf-input"
              maxLength={160}
              autoComplete="name"
              placeholder="e.g. Priya Sharma"
              required
            />
          </Field>
          <Field id="email" label="Email address" required error={errors.email}>
            <input
              {...a11y("email")}
              className="lf-input"
              type="email"
              maxLength={254}
              autoComplete="email"
              placeholder="name@yourbrand.com"
              required
            />
          </Field>
          <Field
            id="phone"
            label="Phone"
            error={errors.phone}
            help="Only used if we need to confirm details."
          >
            <input
              {...a11y("phone", true)}
              className="lf-input"
              type="tel"
              autoComplete="tel"
              maxLength={25}
              placeholder="+91 98765 43210"
            />
          </Field>
        </div>
      </Section>

      <Section
        step={2}
        icon={<Building2 size={18} />}
        title="Brand details"
        subtitle="What the franchise is and where it started."
      >
        <div className="lf-grid">
          <Field id="brand" label="Brand name" required error={errors.brand}>
            <input
              {...a11y("brand")}
              className="lf-input"
              maxLength={160}
              placeholder="e.g. Chai Point"
              required
            />
          </Field>
          <Field id="category" label="Category" required error={errors.category}>
            <select
              {...a11y("category")}
              className="lf-input"
              defaultValue=""
              required
            >
              <option value="" disabled>
                Choose a category
              </option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </Field>
          <Field
            id="website"
            label="Brand website"
            error={errors.website}
            span
            help="We’ll add https:// for you if you leave it out."
          >
            <input
              {...a11y("website", true)}
              onBlur={(e) => {
                const el = e.currentTarget;
                const value = el.value.trim();
                if (value && !/^https?:\/\//i.test(value)) el.value = "https://" + value;
                blur(e);
              }}
              className="lf-input"
              type="url"
              inputMode="url"
              maxLength={300}
              placeholder="https://yourbrand.com"
            />
          </Field>
          <Field id="originCity" label="Origin city" error={errors.originCity}>
            <input
              {...a11y("originCity")}
              className="lf-input"
              maxLength={120}
              autoComplete="address-level2"
              placeholder="e.g. Ahmedabad"
            />
          </Field>
          <Field id="originState" label="Origin state" error={errors.originState}>
            <input
              {...a11y("originState")}
              className="lf-input"
              maxLength={120}
              autoComplete="address-level1"
              placeholder="e.g. Gujarat"
            />
          </Field>
          <Field
            id="outletsCount"
            label="Outlets in India today"
            error={errors.outletsCount}
          >
            <input
              {...a11y("outletsCount")}
              className="lf-input"
              type="number"
              inputMode="numeric"
              min={0}
              max={1000000}
              placeholder="e.g. 25"
            />
          </Field>
        </div>
      </Section>

      <Section
        step={3}
        icon={<IndianRupee size={18} />}
        title="Investment & operations"
        subtitle="Rough figures are fine. Leave anything blank that isn’t fixed yet."
      >
        <div className="lf-grid">
          {(
            [
              ["minInvestment", "Minimum investment", "e.g. 500000"],
              ["maxInvestment", "Maximum investment", "e.g. 1500000"],
              ["franchiseFee", "Franchise fee", "e.g. 200000"],
            ] as const
          ).map(([name, label, placeholder]) => (
            <Field
              key={name}
              id={name}
              label={label}
              error={errors[name]}
              help={formatRupees(money[name] ?? "") ?? "In rupees, digits only."}
            >
              <MoneyInput
                name={name}
                placeholder={placeholder}
                invalid={!!errors[name]}
                onValue={(raw) => setMoney((prev) => ({ ...prev, [name]: raw }))}
                onBlur={blur}
                onChange={change}
              />
            </Field>
          ))}
          <Field id="area" label="Area required" error={errors.area}>
            <input
              {...a11y("area")}
              className="lf-input"
              maxLength={120}
              placeholder="e.g. 200–500 sq ft"
            />
          </Field>
        </div>
      </Section>

      <Section
        step={4}
        icon={<ImagePlus size={18} />}
        title="Logo & photo"
        subtitle="Both optional, but listings with images stand out."
      >
        <div className="lf-uploads">
          <ImageField
            name="logo"
            label="Brand logo"
            hint="PNG, JPEG or WEBP · under 1.5 MB"
            error={errors.logo}
            onPicked={(el) => revalidate(el, true)}
          />
          <ImageField
            name="cover"
            label="Brand or store photo"
            hint="A public photo of the brand · under 1.5 MB"
            wide
            error={errors.cover}
            onPicked={(el) => revalidate(el, true)}
          />
        </div>
      </Section>

      <Section
        step={5}
        icon={<MessageSquare size={18} />}
        title="Anything else?"
        subtitle="Tell us about the opportunity: what makes it special, support offered, expansion plans."
      >
        <Field
          id="message"
          label="Notes for our editors"
          error={errors.message}
          help={`${messageLength} / 2000`}
        >
          <textarea
            {...a11y("message", true)}
            onChange={(e) => setMessageLength(e.currentTarget.value.length)}
            className="lf-input"
            maxLength={2000}
            rows={5}
            placeholder="What makes this franchise worth listing?"
          />
        </Field>
      </Section>

      <label className="form-trap" aria-hidden="true">
        Leave blank
        <input name="company_website" tabIndex={-1} autoComplete="off" />
      </label>

      {((result.error && errorCount === 0) || !enabled) && (
        <div className="lf-alerts">
          {result.error && errorCount === 0 && (
            <p className="notice error" role="alert">
              {result.error}
            </p>
          )}
          {!enabled && (
            <p className="notice">Online submissions are temporarily unavailable.</p>
          )}
        </div>
      )}

      <div className="lf-submit">
        {errorCount > 0 ? (
          <p className="lf-submit-error" role="alert">
            <CircleAlert size={16} aria-hidden="true" />
            {errorCount === 1
              ? "One field needs attention before you submit."
              : `${errorCount} fields need attention before you submit.`}
          </p>
        ) : (
          <p>
            <span className="lf-req">*</span> Required.
            <span className="lf-submit-more">
              {" "}Submitting sends this to our editorial team for review. It
              doesn’t publish or verify anything by itself.
            </span>
          </p>
        )}
        <button className="btn" disabled={!enabled || pending}>
          {pending ? (
            <>
              <Loader2 size={17} className="lf-spin" aria-hidden="true" />
              Submitting…
            </>
          ) : (
            "Submit for review"
          )}
        </button>
      </div>
    </form>
  );
}
