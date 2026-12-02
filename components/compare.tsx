"use client";
import { useSyncExternalStore } from "react";
import { Check, GitCompareArrows } from "lucide-react";
import Link from "next/link";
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
  localStorage.setItem(key, ids.slice(0, 3).join(","));
  window.dispatchEvent(new Event("atlas-compare"));
}
export function CompareButton({
  slug,
  compact = false,
}: {
  slug: string;
  compact?: boolean;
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
      className={compact ? "compare-icon" : "btn secondary"}
      onClick={() =>
        setCompare(saved ? ids.filter((s) => s !== slug) : [...ids, slug])
      }
    >
      {saved ? <Check size={17} /> : <GitCompareArrows size={18} />}{" "}
      {!compact &&
        (saved
          ? "Added to compare"
          : full
            ? "Compare limit reached"
            : "Compare")}
    </button>
  );
}
export function CompareNav() {
  const ids = useCompare();
  return (
    <Link href="/compare" className="compare-nav">
      <GitCompareArrows size={17} /> Compare <span>{ids.length}</span>
    </Link>
  );
}
