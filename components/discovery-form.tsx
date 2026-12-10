"use client";

import Form from "next/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import {
  ChevronDown,
  IndianRupee,
  Layers3,
  Map,
  MapPin,
  Search,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import { budgets, categories, states, type Filters } from "@/lib/catalog";
import {
  availabilityOptions,
  verificationOptions,
  discoveryFilters,
  discoveryHref,
  models,
  sortOptions,
} from "@/lib/discovery-filters";
import { investmentBands } from "@/lib/investment";
import { Dropdown } from "./dropdown";
import { SearchInput } from "./search-input";

type PlaceOptions = { cities: string[]; districts: string[] };

export function DiscoveryForm({
  initial = {},
  hero = false,
  children,
}: {
  initial?: Filters;
  hero?: boolean;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [filters, setFilters] = useState(initial);
  const [placeOptions, setPlaceOptions] = useState<
    Record<string, PlaceOptions>
  >({});
  const requested = useRef(new Set<string>());
  const state = filters.state || "";
  const current = placeOptions[state];
  const cities = current?.cities ?? [];
  const districts = current?.districts ?? [];

  function loadPlaces(next: string) {
    if (requested.current.has(next)) return;
    requested.current.add(next);
    void fetch("/api/locations?" + new URLSearchParams({ state: next }))
      .then(async (response) => {
        if (!response.ok) throw Error();
        const options: PlaceOptions = await response.json();
        setPlaceOptions((previous) => ({ ...previous, [next]: options }));
      })
      .catch(() => {
        requested.current.delete(next);
      });
  }
  function change(key: string, value: string) {
    setFilters((previous) => ({ ...previous, [key]: value }));
  }
  function select(
    name: string,
    label: string,
    options: readonly (string | { value: string; label: string })[],
    placeholder: string,
    icon?: LucideIcon,
  ) {
    return (
      <Dropdown
        key={name}
        appearance="discovery"
        name={name}
        label={label}
        options={options}
        placeholder={placeholder}
        value={filters[name] || ""}
        onChange={(value) => change(name, value)}
        icon={icon}
      />
    );
  }
  const activeAdvanced = Boolean(
    initial.investment ||
    initial.model ||
    initial.availability ||
    initial.verification ||
    initial.district ||
    initial.published ||
    initial.unknown,
  );
  return (
    <Form
      action="/directory"
      className={
        hero ? "discovery-form hero-finder" : "filter-panel discovery-form"
      }
      aria-label={hero ? "Find a franchise" : "Franchise filters"}
      aria-busy={pending}
      onSubmit={(event) => {
        event.preventDefault();
        const next = discoveryFilters(
          Object.fromEntries(new FormData(event.currentTarget)) as Filters,
        );
        startTransition(() => router.push(discoveryHref(next)));
      }}
    >
      {!hero && (
        <h2 className="row">
          <SlidersHorizontal size={18} /> Find franchises
        </h2>
      )}
      {!hero && (
        <SearchInput
          initial={initial.q}
          filters={filters}
          inputId="find-franchise"
        />
      )}
      <div className="discovery-primary">
        {hero ? (
          <SearchInput hero initial={initial.q} filters={filters} />
        ) : (
          <Dropdown
            appearance="discovery"
            name="state"
            label="State or union territory"
            options={states}
            placeholder="All states and UTs"
            value={state}
            icon={Map}
            onChange={(value) => {
              if (value === state) return;
              setFilters((previous) => ({
                ...previous,
                state: value,
                city: "",
                district: "",
              }));
              loadPlaces(value);
            }}
          />
        )}
        <Dropdown
          key={state}
          appearance="discovery"
          name="city"
          label="City"
          options={cities}
          placeholder="Any city"
          value={filters.city || ""}
          freeText
          icon={MapPin}
          onFocus={() => loadPlaces(state)}
          onChange={(value) => change("city", value)}
        />
        {select(
          "budget",
          "Starting budget",
          budgets,
          "Any budget",
          hero ? Layers3 : IndianRupee,
        )}
        {!hero && select("category", "Category", categories, "All categories")}
        {hero && (
          <div className="discovery-actions">
            <button className="btn" type="submit" disabled={pending}>
              {pending ? "Searching…" : "Search franchises"}
            </button>
          </div>
        )}
      </div>
      {!hero && (
        <details
          className="discovery-advanced"
          open={activeAdvanced || undefined}
          onToggle={(event) => {
            if (event.currentTarget.open) loadPlaces(state);
          }}
        >
          <summary>
            More filters <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <div className="discovery-advanced-fields">
            {select(
              "investment",
              "Investment band",
              investmentBands,
              "Any band",
            )}
            {select(
              "availability",
              "Territory availability",
              availabilityOptions,
              "Any status",
            )}
            {select("model", "Operating model", models, "Any model")}
            {select(
              "verification",
              "Verification",
              verificationOptions,
              "All brands",
            )}
            {(districts.length > 0 || filters.district) &&
              select(
                "district",
                "Documented outlet district",
                districts,
                "Any district",
              )}
            {[
              ["unknown", "Include unknown budget or territory values"],
              ["published", "Published profiles only"],
            ].map(([name, label]) => (
              <label className="check" key={name}>
                <input
                  type="checkbox"
                  name={name}
                  value="1"
                  checked={filters[name] === "1"}
                  onChange={(event) =>
                    change(name, event.target.checked ? "1" : "")
                  }
                />{" "}
                {label}
              </label>
            ))}
          </div>
        </details>
      )}
      {!hero && (
        <div className="discovery-presentation">
          {select(
            "sort",
            "Sort by",
            sortOptions.filter(({ value }) => value !== "relevance"),
            "Relevance",
          )}
          {select(
            "group",
            "Group results",
            [{ value: "category", label: "Category" }],
            "No grouping",
          )}
        </div>
      )}
      {hero && children}
      {!hero && (
        <div className="discovery-actions">
          <button className="btn" type="submit" disabled={pending}>
            <Search size={16} aria-hidden="true" />
            {pending ? "Searching…" : "Apply filters"}
          </button>
          <Link href="/directory" className="text-link">
            Reset filters
          </Link>
        </div>
      )}
    </Form>
  );
}
