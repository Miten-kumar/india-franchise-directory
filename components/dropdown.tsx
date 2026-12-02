"use client";

import { useId, useState } from "react";
import Select, { type InputActionMeta } from "react-select";
import { Check, ChevronDown } from "lucide-react";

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
}: Props) {
  const id = useId();
  const choices = options.map((option) =>
    typeof option === "string" ? { value: option, label: option } : option,
  );
  if (placeholder) choices.unshift({ value: "", label: placeholder });
  const [local, setLocal] = useState(defaultValue ?? choices[0]?.value ?? "");
  const [typed, setTyped] = useState("");
  const selected = value ?? local;
  const current =
    choices.find((item) => item.value === selected) ??
    (freeText && selected ? { value: selected, label: selected } : null);
  const custom = typed.trim();
  if (
    freeText &&
    custom &&
    !choices.some((item) => item.label.toLowerCase() === custom.toLowerCase())
  )
    choices.push({ value: custom, label: custom });
  function commit(next: string) {
    setLocal(next);
    onChange?.(next);
  }
  function inputChange(text: string, meta: InputActionMeta) {
    if (meta.action === "input-change") setTyped(text);
    if (meta.action === "input-blur" && freeText && custom) commit(custom);
    if (meta.action !== "input-change") setTyped("");
  }
  return (
    <div
      className={compact ? "dropdown-shell compact" : "field dropdown-shell"}
    >
      <label className={compact ? "sr-only" : undefined} htmlFor={id}>
        {label}
      </label>
      {name && (
        <input
          type="hidden"
          name={name}
          value={freeText && custom ? custom : selected}
          disabled={disabled}
        />
      )}
      <Select<Option, false>
        unstyled
        instanceId={id}
        inputId={id}
        classNamePrefix="directory-select"
        options={choices}
        value={current}
        onChange={(option) => commit(option?.value ?? "")}
        isDisabled={disabled}
        inputValue={typed}
        onInputChange={inputChange}
        placeholder={placeholder ?? "Select…"}
        aria-label={label}
        isSearchable={freeText || options.length > 7}
        menuPlacement="auto"
        maxMenuHeight={296}
        menuPortalTarget={
          typeof document === "undefined" ? undefined : document.body
        }
        styles={{
          menuPortal: (base) => ({ ...base, zIndex: 60, minWidth: 178 }),
        }}
        noOptionsMessage={() => "No matches"}
        components={{
          IndicatorSeparator: null,
          DropdownIndicator: () => (
            <ChevronDown size={15} className="dropdown-chevron" aria-hidden />
          ),
        }}
        formatOptionLabel={(option, { context }) => (
          <span className="dropdown-item">
            <span>{option.label}</span>
            {context === "menu" && selected === option.value && (
              <Check size={15} aria-hidden />
            )}
          </span>
        )}
      />
    </div>
  );
}
