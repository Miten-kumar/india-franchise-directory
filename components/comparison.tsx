"use client";
import { setCompare, useCompare } from "./compare";
import { investment, money, type Brand } from "@/lib/catalog";
import { Dropdown } from "./dropdown";
import Link from "next/link";
export function Comparison({ brands }: { brands: Brand[] }) {
  const ids = useCompare(),
    selected = ids
      .map((id) => brands.find((b) => b.slug === id))
      .filter((b): b is Brand => Boolean(b));
  const pick = (id: string) => {
    if (id && selected.length < 3)
      setCompare([...selected.map((b) => b.slug), id]);
  };
  const fields: [string, (b: Brand) => React.ReactNode][] = [
    ["Category", (b) => b.category],
    ["Origin", (b) => b.origin || "Unconfirmed"],
    ["Products and services", (b) => b.description],
    [
      "Franchise models",
      (b) =>
        b.models.map((m) => (
          <div key={m.name}>
            <b>{m.name}</b>
            <small>Setup investment · {investment(m)}</small>
            <small>Fee · {m.fee == null ? "Undisclosed" : money(m.fee)}</small>
            <small>Royalty · {m.royalty || "Undisclosed"}</small>
            <small>Property · {m.area || "Undisclosed"}</small>
            <small>Staffing · {m.staff || "Undisclosed"}</small>
          </div>
        )),
    ],
    ["Existing outlets", (b) => b.outletSummary || "Unconfirmed"],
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
          "Unknown"
        ),
    ],
    [
      "Source details",
      (b) => (
        <Link className="inline-link" href={"/brands/" + b.slug + "#sources"}>
          View sources and check dates
        </Link>
      ),
    ],
  ];
  return (
    <>
      <div className="compare-options row">
        <Dropdown
          label="Add a franchise"
          value=""
          disabled={selected.length === 3}
          onChange={pick}
          placeholder={
            selected.length === 3 ? "Three profiles selected" : "Choose a brand"
          }
          options={brands
            .filter((b) => !selected.some((s) => s.slug === b.slug))
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((b) => ({ value: b.slug, label: b.name }))}
        />
        <span className="subtle">{selected.length} of 3 selected</span>
        {ids.length > 0 && (
          <button className="text-link" onClick={() => setCompare([])}>
            Clear comparison
          </button>
        )}
      </div>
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
      ) : (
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
      )}
    </>
  );
}
