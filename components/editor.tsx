"use client";
import { useState, useActionState } from "react";
import { Dropdown } from "./dropdown";
import { Plus, Trash2 } from "lucide-react";
import { saveProfile } from "@/app/actions";
import { categories, states, slugify, type Brand } from "@/lib/catalog";
import { CopyLink, Feedback } from "./forms";
type Group = "aliases" | "sources" | "models" | "locations" | "territories";
type Entry = Record<string, string | number | undefined>;
type Field = {
  key: string;
  label: string;
  type?: string;
  options?: readonly string[];
  required?: boolean;
};
const definition: Record<Group, Field[]> = {
  aliases: [
    { key: "name", label: "Documented alternative brand name", required: true },
    { key: "source", label: "Alias evidence URL", type: "url", required: true },
  ],
  sources: [
    { key: "label", label: "Claims supported", required: true },
    { key: "url", label: "Official source URL", type: "url", required: true },
    { key: "checked", label: "Last checked", type: "date", required: true },
  ],
  models: [
    { key: "name", label: "Model name", required: true },
    { key: "source", label: "Source URL", type: "url", required: true },
    { key: "minInvestment", label: "Minimum total setup (₹)", type: "number" },
    { key: "maxInvestment", label: "Maximum total setup (₹)", type: "number" },
    { key: "fee", label: "Franchise fee (₹)", type: "number" },
    { key: "royalty", label: "Royalty terms" },
    { key: "area", label: "Property size" },
    { key: "staff", label: "Staffing" },
    { key: "type", label: "Ownership and operations model", options: ["fofo","foco","cofo","coco"] },
    { key: "setupInteriors", label: "Setup and interiors (₹)", type: "number" },
    { key: "equipment", label: "Equipment (₹)", type: "number" },
    { key: "inventory", label: "Opening inventory (₹)", type: "number" },
    { key: "workingCapital", label: "Working capital (₹)", type: "number" },
    { key: "securityDeposit", label: "Security deposit (₹)", type: "number" },
    { key: "marketingFees", label: "Marketing fees" },
    { key: "recurringCharges", label: "Other recurring charges" },
  ],
  locations: [
    { key: "state", label: "State or UT", options: states, required: true },
    { key: "city", label: "Existing outlet city", required: true },
    { key: "source", label: "Outlet source URL", type: "url", required: true },
  ],
  territories: [
    { key: "state", label: "State or UT", options: states, required: true },
    { key: "city", label: "City or territory (blank for whole state)" },
    {
      key: "status",
      label: "Availability",
      options: ["open", "closed", "unknown"],
      required: true,
    },
    {
      key: "source",
      label: "Availability source URL",
      type: "url",
      required: true,
    },
  ],
};
const headings = {
  aliases: "Documented brand aliases",
  sources: "Official sources",
  models: "Franchise models",
  locations: "Existing outlet locations",
  territories: "New franchise territories",
};
export function Editor({ brand: b }: { brand?: Brand }) {
  const [result, action, pending] = useActionState(saveProfile, {});
  const [collections, setCollections] = useState<Record<Group, Entry[]>>({
    aliases: b?.aliases || [],
    sources: b?.sources || [],
    models: b?.models || [],
    locations: b?.locations || [],
    territories: b?.territories || [],
  });
  function change(
    g: Group,
    i: number,
    key: string,
    value: string | number | undefined,
  ) {
    setCollections((prev) => ({
      ...prev,
      [g]: prev[g].map((r, j) => (j === i ? { ...r, [key]: value } : r)),
    }));
  }
  function add(g: Group) {
    setCollections((prev) => ({ ...prev, [g]: [...prev[g], {}] }));
  }
  return (
    <form
      className="stack"
      action={(fd) => {
        const get = (key: string) => String(fd.get(key) || "").trim();
        const name = get("name");
        const p = {
          ...collections,
          name,
          slug: b?.slug || get("slug") || slugify(name),
          category: get("category"),
          subcategory: get("subcategory") || undefined,
          description: get("description"),
          website: get("website"),
          application: get("application") || undefined,
          trainingSupport: get("trainingSupport") || undefined,
          trainingSource: get("trainingSource") || undefined,
          cover: get("coverUrl")
            ? {
                src: get("coverUrl"),
                alt: get("coverAlt"),
                source: get("coverSource"),
              }
            : undefined,
          logo: get("logoUrl") ? {
            src: get("logoUrl"), alt: get("logoAlt"), source: get("logoSource"),
          } : undefined,
          origin: get("origin") || undefined,
          outletSummary: get("outletSummary") || undefined,
          featured: fd.get("featured") === "on",
        };
        fd.set("payload", JSON.stringify(p));
        fd.set("revision", String(b?.revision || 0));
        action(fd);
      }}
    >
      <section className="panel stack">
        <div className="row">
          <h2>Profile details</h2>
          <span className="pill">{b?.status || "New draft"}</span>
          {b?.status === "published" && <CopyLink slug={b.slug} />}
        </div>
        <div className="fields">
          <label className="field">
            Brand name
            <input required name="name" defaultValue={b?.name} />
          </label>
          <label className="field">
            Permanent URL slug
            <input
              name="slug"
              readOnly={!!b}
              defaultValue={b?.slug}
              placeholder="Generated from brand name"
            />
          </label>
          <Dropdown
            label="Primary category"
            name="category"
            defaultValue={b?.category}
            options={categories}
          />
          <label className="field">
            Subcategory
            <input name="subcategory" defaultValue={b?.subcategory} />
          </label>
          <label className="field">
            Official website
            <input
              type="url"
              required
              name="website"
              defaultValue={b?.website}
            />
          </label>
          <label className="field">
            Origin
            <input name="origin" defaultValue={b?.origin} />
          </label>
        </div>
        <label className="field">
          Official franchise application URL
          <input type="url" name="application" defaultValue={b?.application} />
        </label>
        <label className="field">
          Training and support
          <textarea name="trainingSupport" defaultValue={b?.trainingSupport} />
        </label>
        <label className="field">
          Official training and support source URL
          <input type="url" name="trainingSource" defaultValue={b?.trainingSource} />
        </label>
        <label className="field">
          Products and services
          <textarea name="description" required defaultValue={b?.description} />
        </label>
        <label className="field">
          Existing outlet summary
          <textarea name="outletSummary" defaultValue={b?.outletSummary} />
        </label>
        <label className="check">
          <input type="checkbox" name="featured" defaultChecked={b?.featured} />{" "}
          Feature on homepage
        </label>
      </section>
      <details className="panel">
        <summary>Cover image</summary>
        <div className="stack top-space">
          <p className="subtle">
            Use a direct HTTPS image link, a description and the page it came
            from. Leave the link blank to use the directory cover.
          </p>
          <label className="field">
            Image URL
            <input type="url" name="coverUrl" defaultValue={b?.cover?.src} />
          </label>
          <label className="field">
            Image description
            <input name="coverAlt" defaultValue={b?.cover?.alt} />
          </label>
          <label className="field">
            Image source page
            <input
              type="url"
              name="coverSource"
              defaultValue={b?.cover?.source}
            />
          </label>
        </div>
      </details>
      <details className="panel">
        <summary>Official logo</summary>
        <div className="stack top-space">
          <p className="subtle">Use a brand-authorized public image URL and cite the source that establishes authorization.</p>
          <label className="field">Approved logo URL<input type="url" name="logoUrl" defaultValue={b?.logo?.src} /></label>
          <label className="field">Logo description<input name="logoAlt" maxLength={160} defaultValue={b?.logo?.alt} /></label>
          <label className="field">Authorization source URL<input type="url" name="logoSource" defaultValue={b?.logo?.source} /></label>
        </div>
      </details>
      {(Object.keys(definition) as Group[]).map((g) => (
        <details className="panel" key={g}>
          <summary>
            {headings[g]} ({collections[g].length})
          </summary>
          <div className="stack top-space">
            {collections[g].map((r, i) => (
              <div className="panel stack" key={i}>
                <div className="fields">
                  {definition[g].map((f) =>
                    f.options ? (
                      <Dropdown
                        key={f.key}
                        label={f.label}
                        options={f.options}
                        placeholder="Select…"
                        value={String(r[f.key] ?? "")}
                        onChange={(next) => change(g, i, f.key, next)}
                      />
                    ) : (
                      <label className="field" key={f.key}>
                        {f.label}
                        <input
                          type={f.type || "text"}
                          min={f.type === "number" ? 0 : undefined}
                          step={f.type === "number" ? "any" : undefined}
                          value={r[f.key] ?? ""}
                          onChange={(e) =>
                            change(
                              g,
                              i,
                              f.key,
                              e.target.value === ""
                                ? undefined
                                : f.type === "number"
                                  ? Number(e.target.value)
                                  : e.target.value,
                            )
                          }
                        />
                      </label>
                    ),
                  )}
                </div>
                <button
                  type="button"
                  className="text-link"
                  onClick={() =>
                    setCollections((prev) => ({
                      ...prev,
                      [g]: prev[g].filter((_, j) => i !== j),
                    }))
                  }
                >
                  <Trash2 size={14} /> Remove entry
                </button>
              </div>
            ))}
            <button
              className="btn secondary"
              type="button"
              onClick={() => add(g)}
            >
              <Plus size={15} />
              Add entry
            </button>
          </div>
        </details>
      ))}
      <section className="panel stack">
        <h2>Editorial review</h2>
        <p className="subtle">
          Check the claims, documented franchise model, source URLs and dates
          before publishing. Leave undisclosed figures blank.
        </p>
        <label className="check">
          <input type="checkbox" name="checked" />I reviewed the first-party
          evidence supporting this profile.
        </label>
        <Feedback result={result} />
        <div className="row">
          <button
            name="intent"
            value="publish"
            className="btn"
            disabled={pending}
          >
            Publish profile
          </button>
          <button
            name="intent"
            value="draft"
            className="btn secondary"
            disabled={pending}
          >
            {b?.status === "published" ? "Unpublish to draft" : "Save draft"}
          </button>
        </div>
      </section>
    </form>
  );
}
