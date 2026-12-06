"use client";

import Link from "next/link";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { ChevronDown, MapPin, Search } from "lucide-react";
import { locationPath } from "@/lib/geo";
import { searchText } from "@/lib/search";

/** How many states the compact view shows before the visitor asks for the
 * rest. The widest-covered states come first; search still reaches every one. */
const COMPACT_STATES = 12;

export function LocationBrowser({
  locations,
}: {
  locations: { state: string; city: string }[];
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"states" | "cities">("states");
  const [open, setOpen] = useState("");
  const [all, setAll] = useState(false);
  const [columns, setColumns] = useState(1);
  const grid = useRef<HTMLDivElement>(null);
  const needle = searchText(query);
  const includes = (name: string) => searchText(name).includes(needle);
  const matching = [...Map.groupBy(locations, (location) => location.state)]
    .filter(
      ([state, places]) =>
        includes(state) || places.some(({ city }) => includes(city)),
    )
    .sort(([a], [b]) => a.localeCompare(b, "en-IN"));
  // Showing all 36 states by default buries the rest of the page. The compact
  // view keeps the widest-covered ones; searching or expanding reaches them all.
  const trimmed = !all && !needle && matching.length > COMPACT_STATES;
  const kept = trimmed
    ? new Set(
        [...matching]
          .sort(([, a], [, b]) => b.length - a.length)
          .slice(0, COMPACT_STATES)
          .map(([state]) => state),
      )
    : null;
  const states = kept
    ? matching.filter(([state]) => kept.has(state))
    : matching;
  const allCities = locations
    .filter(({ city, state }) => includes(city) || includes(state))
    .sort(
      (a, b) =>
        a.city.localeCompare(b.city, "en-IN") ||
        a.state.localeCompare(b.state, "en-IN"),
    );
  const trimmedCities =
    !all && !needle && allCities.length > COMPACT_STATES * 2;
  const cities = trimmedCities
    ? allCities.slice(0, COMPACT_STATES * 2)
    : allCities;
  const hasStates = states.length > 0;
  const openIndex = states.findIndex(([state]) => state === open);
  const panelAfter = Math.min(
    states.length - 1,
    (Math.floor(openIndex / columns) + 1) * columns - 1,
  );
  const matchingCities =
    openIndex < 0
      ? []
      : states[openIndex][1]
          .filter(({ city }) => includes(open) || includes(city))
          .sort((a, b) => a.city.localeCompare(b.city, "en-IN"));

  useEffect(() => {
    const element = grid.current;
    if (!element) return;
    function measure() {
      if (element)
        setColumns(
          getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/)
            .length,
        );
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [mode, hasStates]);

  return (
    <div className="location-browser">
      <div className="location-toolbar">
        <label className="location-search">
          <Search size={18} aria-hidden="true" />
          <span className="sr-only">Search states or cities</span>
          <input
            type="search"
            placeholder="Search states or cities"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div
          className="location-switch"
          role="group"
          aria-label="Browse locations by"
        >
          <button
            type="button"
            aria-pressed={mode === "states"}
            onClick={() => setMode("states")}
          >
            States &amp; UTs
          </button>
          <button
            type="button"
            aria-pressed={mode === "cities"}
            onClick={() => setMode("cities")}
          >
            Cities
          </button>
        </div>
      </div>
      {mode === "states" && hasStates && (
        <div className="location-grid" ref={grid}>
          {states.map(([state, places], index) => (
            <Fragment key={state}>
              <button
                type="button"
                className="location-group"
                aria-expanded={open === state}
                id={id + "-state-" + index}
                aria-controls={open === state ? id + "-cities" : undefined}
                onClick={() => setOpen(open === state ? "" : state)}
              >
                <span>
                  {state}
                  <small>
                    {places.length} {places.length === 1 ? "city" : "cities"}
                  </small>
                </span>
                <ChevronDown size={17} aria-hidden="true" />
              </button>
              {openIndex >= 0 && index === panelAfter && (
                <div
                  className="location-group-body"
                  id={id + "-cities"}
                  role="region"
                  aria-labelledby={id + "-state-" + openIndex}
                >
                  <Link
                    className="inline-link"
                    prefetch={false}
                    href={locationPath(open)}
                  >
                    All franchises in {open}
                  </Link>
                  <ul>
                    {matchingCities.map(({ city }) => (
                      <li key={city}>
                        <Link prefetch={false} href={locationPath(open, city)}>
                          {city}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Fragment>
          ))}
        </div>
      )}
      {mode === "cities" && cities.length > 0 && (
        <ul className="location-grid location-city-grid">
          {cities.map(({ state, city }) => (
            <li key={state + "/" + city}>
              <Link prefetch={false} href={locationPath(state, city)}>
                <MapPin size={16} aria-hidden="true" />
                <span>
                  {city}
                  <small>{state}</small>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {(mode === "states" ? trimmed : trimmedCities) && (
        <button
          type="button"
          className="location-more"
          onClick={() => setAll(true)}
        >
          View all locations
          <small>
            {matching.length} states and union territories · {allCities.length}{" "}
            cities
          </small>
        </button>
      )}
      <p className="sr-only" role="status">
        {mode === "states"
          ? states.length + " states and union territories"
          : cities.length + " cities"}
      </p>
      {!(mode === "states" ? matching.length : allCities.length) && (
        <p className="subtle location-empty">No locations match this search.</p>
      )}
    </div>
  );
}
