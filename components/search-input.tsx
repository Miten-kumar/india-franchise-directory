"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { Filters } from "@/lib/catalog";
import { suggest, type SearchOption } from "@/lib/search";

export function SearchInput({
  options = [],
  filters,
  initial = "",
  hero = false,
  inputId,
}: {
  options?: SearchOption[];
  filters?: Filters;
  initial?: string;
  hero?: boolean;
  inputId?: string;
}) {
  const id = useId();
  const fieldId = inputId || id;
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(initial),
    [focused, setFocused] = useState(false),
    [active, setActive] = useState(-1);
  const [remote, setRemote] = useState<{
    key: string;
    items: SearchOption[];
  }>();
  const url =
    filters && query.trim()
      ? "/api/search?" +
        new URLSearchParams(
          Object.fromEntries(
            Object.entries({ ...filters, q: query }).filter(
              (entry): entry is [string, string] => Boolean(entry[1]),
            ),
          ),
        )
      : "";
  const items =
    url && remote?.key === url ? remote.items : suggest(options, query);
  const waiting = Boolean(url) && remote?.key !== url;
  const open = focused && query.trim().length > 0;
  useEffect(() => {
    if (!open || !url) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      void fetch(url, { signal: controller.signal })
        .then(async (response) => {
          setRemote({
            key: url,
            items: response.ok ? await response.json() : [],
          });
        })
        .catch(() => {
          if (!controller.signal.aborted) setRemote({ key: url, items: [] });
        });
    }, 160);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [open, url]);
  useEffect(() => {
    if (open && active >= 0)
      document
        .getElementById(id + "-" + active)
        ?.scrollIntoView({ block: "nearest" });
  }, [active, id, open]);
  function choose(option: SearchOption) {
    // Native GET submission preserves the user's location, budget and other filters.
    if (!input.current) return;
    input.current.value = option.value;
    setQuery(option.value);
    setFocused(false);
    setActive(-1);
    input.current.form?.requestSubmit();
  }
  return (
    <div
      className={hero ? "autocomplete search-field" : "autocomplete field wide"}
    >
      {hero ? (
        <Search size={19} aria-hidden="true" />
      ) : (
        <label htmlFor={fieldId}>Search</label>
      )}
      <input
        ref={input}
        id={fieldId}
        role="combobox"
        aria-label={hero ? "Search brands or categories" : "Search"}
        name="q"
        placeholder={hero ? "Search brands or categories" : "Brand or keyword"}
        autoComplete="off"
        maxLength={120}
        value={query}
        aria-autocomplete="list"
        aria-expanded={open && items.length > 0}
        aria-controls={open && items.length ? id + "-options" : undefined}
        aria-activedescendant={
          open && items[active] ? id + "-" + active : undefined
        }
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setActive(-1);
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setFocused(true);
          setActive(-1);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape") {
            if (open) {
              e.preventDefault();
              setFocused(false);
              setActive(-1);
            }
            return;
          }
          if (items.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setFocused(true);
            setActive(
              e.key === "ArrowDown"
                ? (active + 1) % items.length
                : active <= 0
                  ? items.length - 1
                  : active - 1,
            );
            return;
          }
          if (e.key === "Enter" && open && items[active]) {
            e.preventDefault();
            choose(items[active]);
          }
        }}
      />
      {open &&
        (items.length ? (
          <ul
            className="search-suggestions"
            id={id + "-options"}
            role="listbox"
            aria-label="Search suggestions"
          >
            {items.map((item, i) => (
              <li
                key={item.value + item.detail}
                role="option"
                id={id + "-" + i}
                aria-selected={i === active}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => choose(item)}
              >
                <span>{item.value}</span>
                <small>{item.detail}</small>
              </li>
            ))}
          </ul>
        ) : (
          <div className="search-suggestions search-empty" role="status">
            {waiting ? "Finding suggestions…" : "No matching suggestions."}
          </div>
        ))}
    </div>
  );
}
