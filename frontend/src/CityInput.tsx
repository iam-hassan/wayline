import { useEffect, useId, useRef, useState } from "react";
import { CornerDownLeft, MapPin, Search, X } from "lucide-react";
import type { City } from "./trip";
import { useCitySearch } from "./citySearch";

type Props = { label: string; value?: City; change: (c?: City) => void };

export function CityInput({ label, value, change }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState("");
  const query = value?.name ?? text;
  const { results, message } = useCitySearch(open && !value ? text : "");
  const expanded = !!(open && !value && (results.length || message));
  // Keep the keyboard selection on the same city if more suggestions arrive.
  const index = Math.max(
    0,
    results.findIndex((city) => city.name === highlight),
  );
  const optionId = id + "-option-" + index;
  useEffect(() => {
    if (expanded && results.length)
      document.getElementById(optionId)?.scrollIntoView({ block: "nearest" });
  }, [expanded, optionId, results.length]);

  function edit(next: string) {
    setText(next);
    setHighlight("");
    setOpen(true);
    change();
  }
  function choose(city: City) {
    change(city);
    setOpen(false);
    setText("");
    setHighlight("");
  }
  return (
    <div
      className="city"
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        // A fully specified label is unambiguous. Never pick a partial name on blur.
        const typed = query
          .trim()
          .replace(/\s*,\s*/, ", ")
          .toLowerCase();
        const exact = results.find((city) => city.name.toLowerCase() === typed);
        if (exact) choose(exact);
        else setOpen(false);
      }}
    >
      <label htmlFor={id}>{label}</label>
      <div className="field">
        {value ? <MapPin /> : <Search />}
        <input
          ref={input}
          id={id}
          role="combobox"
          aria-expanded={expanded}
          aria-autocomplete="list"
          aria-controls={id + "-list"}
          aria-activedescendant={
            expanded && results.length ? optionId : undefined
          }
          autoComplete="off"
          spellCheck={false}
          required
          maxLength={90}
          placeholder="City or city, state"
          value={query}
          onFocus={(e) => {
            setOpen(true);
            if (value) e.currentTarget.select();
          }}
          onChange={(e) => edit(e.target.value)}
          onKeyDown={(e) => {
            if (value || e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setOpen(true);
              if (results.length) {
                const next =
                  (index + (e.key === "ArrowDown" ? 1 : -1) + results.length) %
                  results.length;
                setHighlight(results[next].name);
              }
            } else if (e.key === "Escape" && expanded) {
              e.preventDefault();
              setOpen(false);
              setHighlight("");
            } else if (e.key === "Enter" && expanded) {
              e.preventDefault();
              if (results[index]) choose(results[index]);
            }
          }}
        />
        {query && (
          <button
            type="button"
            className="icon"
            aria-label={"Clear " + label}
            onClick={() => {
              edit("");
              input.current?.focus();
            }}
          >
            <X />
          </button>
        )}
      </div>
      <div
        role="listbox"
        aria-label={label + " suggestions"}
        id={id + "-list"}
        hidden={!expanded}
        className="suggestions"
      >
        {message && <p role="status">{message}</p>}
        {results.map((city, i) => (
          <button
            type="button"
            tabIndex={-1}
            role="option"
            aria-selected={index === i}
            id={id + "-option-" + i}
            key={city.name}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(city)}
          >
            <MapPin />
            <span>{city.name}</span>
            {index === i && (
              <CornerDownLeft className="enter-hint" aria-hidden="true" />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
