"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Search } from "lucide-react";
import { suggest, type SearchOption } from "@/lib/search";

export function SearchInput({
  options,
  initial = "",
  hero = false,
}: {
  options: SearchOption[];
  initial?: string;
  hero?: boolean;
}) {
  const id = useId(),
    input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(initial),
    [focused, setFocused] = useState(false),
    [active, setActive] = useState(-1);
  const items = suggest(options, query);
  const open = focused && query.trim().length > 0;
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
        <label htmlFor={id}>Search</label>
      )}
      <input
        ref={input}
        id={id}
        role="combobox"
        aria-label={hero ? "Search brands or categories" : "Search"}
        name="q"
        placeholder={hero ? "Search brands or categories" : "Brand or keyword"}
        autoComplete="off"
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
            No matching suggestions.
          </div>
        ))}
    </div>
  );
}
