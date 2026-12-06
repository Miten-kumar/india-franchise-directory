"use client";
import { useState } from "react";
import { monthlyScenario, setupTotal } from "@/lib/investment";

const setup = [
  "Franchise fee",
  "Fit-out and interiors",
  "Equipment",
  "Opening inventory",
  "Working capital",
  "Security deposit",
  "Other setup costs",
];
const monthly = [
  "Rent",
  "Staff",
  "Inventory",
  "Utilities",
  "Marketing",
  "Other operating costs",
];
const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
export function FinancialCalculator() {
  const [values, setValues] = useState<Record<string, string>>({});
  const value = (key: string) => {
    const number = Number(values[key]);
    return Number.isFinite(number) ? Math.max(0, number) : 0;
  };
  const invested = setupTotal(setup.map(value));
  const result = monthlyScenario(
    invested,
    value("Monthly revenue"),
    monthly.map(value),
    Math.min(100, value("Royalty percentage")),
  );
  const input = (label: string, percent = false) => (
    <label key={label} className="field">
      {label}
      {percent ? " (%)" : " (₹)"}
      <input
        type="number"
        min={0}
        max={percent ? 100 : 100000000000}
        step="any"
        value={values[label] ?? ""}
        onChange={(event) => {
          const next = event.target.value;
          if (
            next === "" ||
            (Number(next) >= 0 &&
              Number(next) <= (percent ? 100 : 100000000000))
          )
            setValues((current) => ({ ...current, [label]: next }));
        }}
      />
    </label>
  );
  return (
    <div className="calculator-grid financial-grid">
      <section className="panel stack">
        <h2>One-time setup</h2>
        {setup.map((label) => input(label))}
      </section>
      <section className="panel stack">
        <h2>Monthly operations</h2>
        {input("Monthly revenue")}
        {monthly.map((label) => input(label))}
        {input("Royalty percentage", true)}
      </section>
      <section className="panel" aria-labelledby="scenario">
        <h2 id="scenario">Your estimated scenario</h2>
        <dl className="scenario-results" aria-live="polite">
          <div>
            <dt>Total setup</dt>
            <dd>{inr.format(invested)}</dd>
          </div>
          <div>
            <dt>Monthly royalty</dt>
            <dd>{inr.format(result.royalty)}</dd>
          </div>
          <div>
            <dt>Monthly operating costs</dt>
            <dd>{inr.format(result.monthlyCosts)}</dd>
          </div>
          <div>
            <dt>Estimated monthly operating profit</dt>
            <dd>{inr.format(result.profit)}</dd>
          </div>
          <div>
            <dt>Estimated payback</dt>
            <dd>
              {result.paybackMonths != null && invested > 0
                ? result.paybackMonths.toFixed(1) + " months"
                : "Unavailable"}
            </dd>
          </div>
        </dl>
        <p className="subtle">
          Payback divides setup costs by monthly operating profit. Include
          taxes, financing, owner salary or other costs in your assumptions
          where relevant.
        </p>
        <button className="btn secondary" onClick={() => setValues({})}>
          Clear assumptions
        </button>
      </section>
    </div>
  );
}
