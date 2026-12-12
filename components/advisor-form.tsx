"use client";
import { useState } from "react";
import Link from "next/link";
import { CircleAlert, ExternalLink, Sparkles } from "lucide-react";
import { CompareButton } from "./compare";

type Fact = { id: string; label: string; value: string; source: string; checked: string };
type Point = { text: string; cite: string[] };
type Pick = {
  slug: string;
  name: string;
  category: string;
  website: string;
  reasons: Point[];
  cautions: Point[];
  facts: Fact[];
};
type Result = {
  filters: Record<string, string | undefined>;
  usedModel: boolean;
  summary: string;
  picks: Pick[];
  missing: string[];
  followUp: string | null;
};

const examples = [
  "I have ₹15 lakh, 300 sq ft, Ahmedabad, food category.",
  "Looking for a retail franchise under ₹10 lakh in Pune.",
  "Education franchise, open territory in Jaipur, any budget.",
];

function Citations({ cite, facts }: { cite: string[]; facts: Fact[] }) {
  if (!cite.length) return null;
  return (
    <span className="cite-chips">
      {cite.map((id) => {
        const fact = facts.find((f) => f.id === id);
        if (!fact) return null;
        return (
          <a
            key={id}
            className="cite-chip"
            href={fact.source}
            target="_blank"
            rel="noreferrer noopener"
            title={fact.label + ": " + fact.value + " — checked " + fact.checked}
          >
            <ExternalLink size={11} aria-hidden="true" /> source
          </a>
        );
      })}
    </span>
  );
}

function PickCard({ pick }: { pick: Pick }) {
  return (
    <article className="panel advisor-pick">
      <header className="advisor-pick-head">
        <div>
          <Link href={"/brands/" + pick.slug}>{pick.name}</Link>
          <p className="subtle">{pick.category}</p>
        </div>
        <CompareButton slug={pick.slug} compact />
      </header>
      {pick.reasons.length > 0 && (
        <ul className="advisor-points">
          {pick.reasons.map((r, i) => (
            <li key={i}>
              {r.text} <Citations cite={r.cite} facts={pick.facts} />
            </li>
          ))}
        </ul>
      )}
      {pick.cautions.length > 0 && (
        <ul className="advisor-points advisor-cautions">
          {pick.cautions.map((c, i) => (
            <li key={i}>
              <CircleAlert size={13} aria-hidden="true" /> {c.text}{" "}
              <Citations cite={c.cite} facts={pick.facts} />
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

export function AdvisorForm() {
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function ask(text: string) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/advisor", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: text }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "The advisor couldn't answer that just now.");
        setResult(null);
      } else {
        setResult(data);
      }
    } catch {
      setError("The advisor couldn't answer that just now.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="stack">
      <form
        className="advisor-ask panel"
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim()) void ask(query.trim());
        }}
      >
        <label className="field" htmlFor="advisor-query">
          Describe what you're looking for
          <textarea
            id="advisor-query"
            rows={3}
            maxLength={300}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="I have ₹15 lakh, 300 sq ft, Ahmedabad, food category."
          />
        </label>
        <div className="advisor-examples">
          {examples.map((example) => (
            <button
              key={example}
              type="button"
              className="chip"
              onClick={() => {
                setQuery(example);
                void ask(example);
              }}
            >
              <Sparkles size={14} aria-hidden="true" /> {example}
            </button>
          ))}
        </div>
        <button className="btn" disabled={pending || !query.trim()}>
          {pending ? "Thinking…" : "Ask the advisor"}
        </button>
      </form>

      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}

      {result && (
        <div className="stack advisor-results" aria-live="polite">
          <p className="subtle">
            <span className="advisor-source-badge">
              {result.usedModel ? "AI-written, fact-checked" : "Plain template, no model used"}
            </span>{" "}
            {result.summary}
          </p>
          {result.picks.map((pick) => (
            <PickCard key={pick.slug} pick={pick} />
          ))}
          {result.missing.length > 0 && (
            <p className="subtle">
              Not documented for these picks: {result.missing.join(", ")}.
            </p>
          )}
          {result.followUp && <p className="subtle">{result.followUp}</p>}
          <p className="subtle advisor-disclaimer">
            Based on documented figures from published, cited sources. Not financial advice.
          </p>
        </div>
      )}
    </div>
  );
}
