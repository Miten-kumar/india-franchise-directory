import Link from "next/link";
import { MapPin, SlidersHorizontal, Tag } from "lucide-react";
import { catalogueSummary } from "@/lib/public-dashboard";
import { investmentBands } from "@/lib/investment";
import { discoveryHref } from "@/lib/discovery-filters";
import { categories } from "@/lib/catalog";
import { catIcons } from "./brand";

/**
 * Shortcuts into the directory, built from what the catalogue actually
 * documents today: the lowest investment bands that hold brands, the largest
 * category and the state with the widest documented city coverage. Nothing
 * here is a fixed list, so a chip never leads to an empty result page.
 */
export async function QuickSearch() {
  const summary = await catalogueSummary();
  const bands = investmentBands
    .filter((band) => summary.availableBands.includes(band.value))
    .slice(0, 2)
    .map((band) => ({
      key: "band-" + band.value,
      href: "/investment/" + band.value,
      label: band.label,
      icon: Tag,
    }));
  const topCategory = Object.entries(summary.categoryCounts).sort(
    (a, b) => b[1] - a[1],
  )[0];
  const states = new Map<string, number>();
  for (const { state } of summary.locations)
    states.set(state, (states.get(state) ?? 0) + 1);
  const topState = [...states].sort((a, b) => b[1] - a[1])[0];
  const chips = [
    ...bands,
    ...(topCategory
      ? [
          {
            key: "category",
            href: discoveryHref({ category: topCategory[0] }),
            label: topCategory[0],
            icon:
              catIcons[
                categories.indexOf(
                  topCategory[0] as (typeof categories)[number],
                )
              ] ?? Tag,
          },
        ]
      : []),
    ...(topState
      ? [
          {
            key: "state",
            href: discoveryHref({ state: topState[0] }),
            label: topState[0],
            icon: MapPin,
          },
        ]
      : []),
  ];
  if (!chips.length) return null;
  return (
    <div className="quick-search">
      <span id="quick-search-label">Quick search:</span>
      <ul aria-labelledby="quick-search-label">
        {chips.map(({ key, href, label, icon: Icon }) => (
          <li key={key}>
            <Link className="chip" href={href}>
              <Icon size={14} aria-hidden="true" />
              {label}
            </Link>
          </li>
        ))}
        <li>
          <Link className="chip" href="/directory#find-franchise">
            <SlidersHorizontal size={14} aria-hidden="true" />
            All filters
          </Link>
        </li>
      </ul>
    </div>
  );
}
