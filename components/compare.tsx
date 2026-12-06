"use client";
import { useSyncExternalStore } from "react";
import { Check, Copy } from "lucide-react";
import Link from "next/link";
import { trackEvent } from "./track-event";
const key = "atlas-compare";
function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener("atlas-compare", cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener("atlas-compare", cb);
  };
}
function snapshot() {
  try {
    return localStorage.getItem(key) || "";
  } catch {
    return "";
  }
}
export function useCompare() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => "");
  return raw.split(",").filter(Boolean).slice(0, 3);
}
export function setCompare(ids: string[]) {
  const previous = snapshot().split(",").filter(Boolean);
  try {
    localStorage.setItem(key, ids.slice(0, 3).join(","));
  } catch {
    return;
  }
  if (ids.length >= 2 && ids.length > previous.length) {
    const brand = ids.find((slug) => !previous.includes(slug));
    trackEvent({ kind: "compare", brand });
  }
  window.dispatchEvent(new Event("atlas-compare"));
}
export function CompareButton({
  slug,
  compact = false,
  inline = false,
}: {
  slug: string;
  compact?: boolean;
  inline?: boolean;
}) {
  const ids = useCompare(),
    saved = ids.includes(slug),
    full = !saved && ids.length === 3;
  const label = saved
    ? "Remove from comparison"
    : full
      ? "Comparison is full"
      : "Add to compare";
  return (
    <button
      type="button"
      disabled={full}
      title={label}
      aria-label={label}
      aria-pressed={saved}
      className={
        compact ? "compare-icon" : inline ? "card-compare" : "btn secondary"
      }
      onClick={() =>
        setCompare(saved ? ids.filter((s) => s !== slug) : [...ids, slug])
      }
    >
      {saved ? (
        <Check size={inline ? 15 : 17} aria-hidden="true" />
      ) : (
        <Copy size={inline ? 15 : 18} aria-hidden="true" />
      )}{" "}
      {!compact &&
        (inline ? (
          <span className="compare-label">{saved ? "Added" : "Compare"}</span>
        ) : saved ? (
          "Added to compare"
        ) : full ? (
          "Compare limit reached"
        ) : (
          "Compare"
        ))}
    </button>
  );
}
export function CompareNav() {
  const ids = useCompare();
  return (
    <Link
      href="/compare"
      className="compare-nav"
      aria-label={"Compare franchises, " + ids.length + " selected"}
    >
      <Copy size={17} aria-hidden="true" />{" "}
      <b className="compare-nav-label">Compare</b>
      {ids.length > 0 && <span>{ids.length}</span>}
    </Link>
  );
}
