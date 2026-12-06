"use client";
import { useEffect, useState } from "react";
import { setCompare, useCompare } from "./compare";
import {
  NOT_DOCUMENTED,
  displayDate,
  investment,
  money,
  type Brand,
} from "@/lib/catalog";
import { Dropdown } from "./dropdown";
import Link from "next/link";
type ComparisonBrand = Pick<
  Brand,
  | "slug"
  | "name"
  | "category"
  | "origin"
  | "description"
  | "models"
  | "locations"
  | "territories"
  | "outletSummary"
  | "trainingSupport"
  | "application"
  | "website"
  | "sources"
> & { documentedOutlets: number | null };
type Identity = Pick<Brand, "slug" | "name">;
export function Comparison({ brands }: { brands: Identity[] }) {
  const ids = useCompare();
  const selectedIdentities = ids.flatMap(
    (id) => brands.find((brand) => brand.slug === id) ?? [],
  );
  const selectedKey = selectedIdentities.map(({ slug }) => slug).join(",");
  const [loaded, setLoaded] = useState<{
    key: string;
    brands: ComparisonBrand[];
    failed: boolean;
  }>();
  const selected = loaded?.key === selectedKey ? loaded.brands : [];
  useEffect(() => {
    if (!selectedKey) return;
    const controller = new AbortController();
    void Promise.all(
      selectedKey.split(",").map(async (slug) => {
        try {
          const response = await fetch("/api/v1/brands/" + slug, {
            signal: controller.signal,
          });
          if (!response.ok) return null;
          return (await response.json()) as ComparisonBrand;
        } catch {
          return null;
        }
      }),
    ).then((results) => {
      if (!controller.signal.aborted)
        setLoaded({
          key: selectedKey,
          brands: results.filter((item) => item !== null),
          failed: results.includes(null),
        });
    });
    return () => controller.abort();
  }, [selectedKey]);
  const pick = (id: string) => {
    if (id && selectedIdentities.length < 3)
      setCompare([...selectedIdentities.map((b) => b.slug), id]);
  };
  const fields: [string, (b: ComparisonBrand) => React.ReactNode][] = [
    ["Category", (b) => b.category],
    ["Origin", (b) => b.origin || NOT_DOCUMENTED],
    ["Products and services", (b) => b.description],
    [
      "Franchise models",
      (b) =>
        b.models.map((m) => (
          <div key={m.name}>
            <b>{m.name}</b>
            <small>Setup investment · {investment(m)}</small>
            <small>Fee · {m.fee == null ? NOT_DOCUMENTED : money(m.fee)}</small>
            <small>Royalty · {m.royalty || NOT_DOCUMENTED}</small>
            <small>Property · {m.area || NOT_DOCUMENTED}</small>
            <small>Staffing · {m.staff || NOT_DOCUMENTED}</small>
          </div>
        )),
    ],
    ["Reported outlet footprint", (b) => b.outletSummary || NOT_DOCUMENTED],
    [
      "Documented outlet addresses",
      (b) => b.documentedOutlets || NOT_DOCUMENTED,
    ],
    [
      "Documented operating cities",
      (b) =>
        b.locations.length ? (
          <details>
            <summary>{b.locations.length} city records</summary>
            {b.locations.map((l) => (
              <small key={l.state + l.city}>
                {l.city}, {l.state}
              </small>
            ))}
          </details>
        ) : (
          NOT_DOCUMENTED
        ),
    ],
    [
      "Training and business support",
      (b) => b.trainingSupport || NOT_DOCUMENTED,
    ],
    [
      "Official contact",
      (b) => (
        <a
          className="inline-link"
          href={b.application || b.website}
          target="_blank"
          rel="noreferrer"
        >
          {b.application ? "Official application" : "Official website"}
        </a>
      ),
    ],
    [
      "New territories",
      (b) =>
        b.territories.length ? (
          <details>
            <summary>{b.territories.length} territory records</summary>
            {b.territories.map((t, i) => (
              <small key={i}>
                {t.city || t.state} · {t.status}
              </small>
            ))}
          </details>
        ) : (
          NOT_DOCUMENTED
        ),
    ],
    [
      "Source details",
      (b) => (
        <Link className="inline-link" href={"/brands/" + b.slug + "#sources"}>
          {b.sources.length} {b.sources.length === 1 ? "source" : "sources"}
          {b.sources.length > 0 &&
            " · Latest check " +
              displayDate(
                b.sources
                  .map((s) => s.checked)
                  .sort()
                  .at(-1)!,
              )}
        </Link>
      ),
    ],
  ];
  return (
    <>
      <Link className="inline-link" href="/calculators">
        Calculate your own setup and monthly operating costs
      </Link>
      <div className="compare-options row top-space">
        <Dropdown
          label="Add a franchise"
          value=""
          disabled={selectedIdentities.length === 3}
          onChange={pick}
          placeholder={
            selectedIdentities.length === 3
              ? "Three profiles selected"
              : "Choose a brand"
          }
          options={brands
            .filter((b) => !selectedIdentities.some((s) => s.slug === b.slug))
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((b) => ({ value: b.slug, label: b.name }))}
        />
        <span className="subtle">
          {selectedIdentities.length} of 3 selected
        </span>
        {ids.length > 0 && (
          <button className="text-link" onClick={() => setCompare([])}>
            Clear comparison
          </button>
        )}
      </div>
      {selectedKey && loaded?.key !== selectedKey && (
        <p role="status">Loading selected profiles…</p>
      )}
      {selectedKey && loaded?.key === selectedKey && loaded.failed && (
        <p className="notice error" role="status">
          Some profiles couldn’t be loaded. Refresh the page to retry.
        </p>
      )}
      {selected.length ? (
        <div className="panel tab-wrap">
          <table className="data-table compare-table">
            <thead>
              <tr>
                <th>Compare details</th>
                {selected.map((b) => (
                  <th key={b.slug}>
                    <Link href={"/brands/" + b.slug}>{b.name}</Link>
                    <button
                      className="block-small"
                      onClick={() =>
                        setCompare(ids.filter((id) => id !== b.slug))
                      }
                    >
                      Remove
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {fields.map(([k, fn]) => (
                <tr key={k}>
                  <th scope="row">{k}</th>
                  {selected.map((b) => (
                    <td key={b.slug}>
                      <div className="comparison-cell">{fn(b)}</div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : !selectedKey ? (
        <div className="empty">
          <h2>Choose your first franchise</h2>
          <p>
            Select a brand above or use the compare control on a directory
            profile.
          </p>
          <Link href="/directory" className="btn secondary">
            Browse directory
          </Link>
        </div>
      ) : null}
    </>
  );
}
