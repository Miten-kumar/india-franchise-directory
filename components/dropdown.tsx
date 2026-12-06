"use client";

import { useId, useRef, useState } from "react";
import Select, { type InputActionMeta, type SelectInstance } from "react-select";
import { Check, ChevronDown, X, type LucideIcon } from "lucide-react";

type Option = { value: string; label: string };
type Props = {
  label: string;
  options: readonly (string | Option)[];
  name?: string;
  placeholder?: string;
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  freeText?: boolean;
  compact?: boolean;
  appearance?: "discovery";
  icon?: LucideIcon;
  onFocus?: () => void;
};

export function Dropdown({
  label,
  options,
  name,
  placeholder,
  defaultValue,
  value,
  onChange,
  disabled = false,
  freeText = false,
  compact = false,
  appearance,
  icon: Icon,
  onFocus,
}: Props) {
  const id = useId();
  const choices = options.map((option) =>
    typeof option === "string" ? { value: option, label: option } : option,
  );
  if (placeholder) choices.unshift({ value: "", label: placeholder });
  const [local, setLocal] = useState(defaultValue ?? choices[0]?.value ?? "");
  const [typed, setTyped] = useState<string | null>(null);
  const draft = useRef<string | null>(null);
  const select = useRef<SelectInstance<Option, false>>(null);
  const discovery = appearance === "discovery";
  const selected = value ?? local;
  const current =
    freeText && (!selected || typed !== null)
      ? null
      : (choices.find((item) => item.value === selected) ??
        ((freeText || discovery) && selected
          ? { value: selected, label: selected }
          : null));
  const custom = typed?.trim() ?? "";
  const match = (text: string) =>
    choices.find((item) => item.label.toLowerCase() === text.toLowerCase());
  const submitted =
    freeText && typed !== null ? (match(custom)?.value ?? custom) : selected;
  const showClear = freeText && !disabled && Boolean(selected || custom);
  if (freeText && custom && !match(custom))
    choices.push({ value: custom, label: custom });
  function commit(next: string) {
    if (value === undefined) setLocal(next);
    onChange?.(next);
  }
  function updateDraft(next: string | null) {
    draft.current = next;
    setTyped(next);
  }
  function inputChange(text: string, meta: InputActionMeta) {
    if (meta.action === "input-change") {
      updateDraft(freeText ? text.slice(0, 120) : text);
      return;
    }
    if (meta.action === "input-blur" && freeText && draft.current !== null) {
      const pending = draft.current.trim();
      commit(match(pending)?.value ?? pending);
    }
    updateDraft(null);
  }
  return (
    <div
      className={
        compact
          ? "dropdown-shell compact"
          : "field dropdown-shell" + (discovery ? " discovery-select" : "")
      }
    >
      <label className={compact ? "sr-only" : undefined} htmlFor={id}>
        {label}
      </label>
      {name && (
        <input
          type="hidden"
          name={name}
          value={submitted}
          disabled={disabled}
        />
      )}
      <div
        className={
          "dropdown-control" +
          (Icon ? " with-icon" : "") +
          (showClear ? " has-clear" : "")
        }
      >
        {Icon && (
          <Icon className="dropdown-leading" size={16} aria-hidden="true" />
        )}
        <Select<Option, false>
          ref={select}
          unstyled
          instanceId={id}
          inputId={id}
          classNamePrefix="directory-select"
          options={choices}
          value={current}
          onChange={(option) => {
            updateDraft(null);
            commit(option?.value ?? "");
          }}
          isDisabled={disabled}
          inputValue={typed ?? ""}
          onInputChange={inputChange}
          onFocus={onFocus}
          placeholder={placeholder ?? "Select…"}
          aria-label={label}
          isSearchable={freeText || options.length > 7}
          isClearable={freeText}
          tabSelectsValue={!discovery}
          menuPlacement="auto"
          menuPosition={discovery ? "fixed" : "absolute"}
          menuShouldScrollIntoView={!discovery}
          /* The rendered menu adds padding and a border to this list height,
             so keep it under the space react-select measures before it picks a
             side. A taller list overflows a short phone viewport. */
          maxMenuHeight={discovery ? 230 : 296}
          menuPortalTarget={
            typeof document === "undefined" ? undefined : document.body
          }
          styles={{
            menuPortal: (base) => ({
              ...base,
              zIndex: 60,
              ...(discovery ? {} : { minWidth: 178 }),
            }),
          }}
          classNames={
            discovery
              ? {
                  menu: ({ placement }) => "discovery-select-menu " + placement,
                }
              : undefined
          }
          noOptionsMessage={() => "No matches"}
          components={{
            ClearIndicator: () => null,
            IndicatorSeparator: null,
            DropdownIndicator: () => (
              <ChevronDown size={15} className="dropdown-chevron" aria-hidden />
            ),
          }}
          formatOptionLabel={(option, { context }) => (
            <span className="dropdown-item">
              <span>{option.label}</span>
              {context === "menu" && selected === option.value && (
                <Check size={15} strokeWidth={2.4} aria-hidden />
              )}
            </span>
          )}
        />
        {showClear && (
          <button
            type="button"
            className="dropdown-clear"
            aria-label={"Clear " + label.toLowerCase()}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              updateDraft(null);
              commit("");
              select.current?.focus();
            }}
          >
            <X size={15} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
