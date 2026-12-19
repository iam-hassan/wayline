import { useEffect, useId, useState } from "react";
import {
  ArrowDownUp,
  ArrowRight,
  LoaderCircle,
  MapPin,
  Search,
  X,
} from "lucide-react";
import {
  initialDeparture,
  inputDate,
  sample,
  type City,
  type RequestTrip,
} from "./trip";
import { IntervalPicker } from "./ui";

function CityInput({
  label,
  value,
  change,
}: {
  label: string;
  value?: City;
  change: (c?: City) => void;
}) {
  const id = useId();
  const [query, setQuery] = useState(value?.name ?? "");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<City[]>([]);
  const [index, setIndex] = useState(0);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (open && results[index])
      document.getElementById(id + index)?.scrollIntoView({ block: "nearest" });
  }, [open, results, index, id]);
  useEffect(() => {
    if (value) setQuery(value.name);
  }, [value]);
  useEffect(() => {
    setIndex(0);
    setResults([]);
    if (!open || value || query.trim().length < 2) {
      setMessage("");
      return;
    }
    const controller = new AbortController();
    setMessage("Searching…");
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          "/api/cities?q=" + encodeURIComponent(query.trim()),
          { signal: controller.signal },
        );
        const data = await response.json();
        if (!response.ok) throw new Error();
        setResults(data.cities);
        setMessage(
          data.cities.length ? "" : "No matches. Try a different US city.",
        );
      } catch {
        if (!controller.signal.aborted)
          setMessage("Search unavailable. Try again.");
      }
    }, 300);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query, open, value]);
  function choose(c: City) {
    change(c);
    setQuery(c.name);
    setOpen(false);
  }
  return (
    <div
      className="city"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <label htmlFor={id}>{label}</label>
      <div className="field">
        {value ? <MapPin /> : <Search />}
        <input
          id={id}
          role="combobox"
          aria-expanded={open && !value}
          aria-autocomplete="list"
          aria-controls={id + "-list"}
          aria-activedescendant={results[index] ? id + index : undefined}
          autoComplete="off"
          required
          placeholder="Search US cities"
          value={query}
          onFocus={(e) => {
            setOpen(true);
            e.currentTarget.select();
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            change();
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (!open || value) return;
            if (e.key === "Escape") {
              setOpen(false);
              e.preventDefault();
              return;
            }
            if (!results.length) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setIndex(
                (index + (e.key === "ArrowDown" ? 1 : -1) + results.length) %
                  results.length,
              );
            }
            if (e.key === "Enter") {
              e.preventDefault();
              choose(results[index]);
            }
          }}
        />
        {query && (
          <button
            type="button"
            className="icon"
            aria-label={"Clear " + label}
            onClick={() => {
              setQuery("");
              change();
              document.getElementById(id)?.focus();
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
        hidden={!open || !!value || (!message && !results.length)}
        className="suggestions"
      >
        {message && <p>{message}</p>}
        {results.map((c, i) => (
          <button
            type="button"
            tabIndex={-1}
            role="option"
            aria-selected={index === i}
            id={id + i}
            key={c.name}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(c)}
          >
            <MapPin />
            {c.name}
          </button>
        ))}
      </div>
    </div>
  );
}

export function TripForm({
  initial,
  submit,
  busy,
  error,
}: {
  initial?: RequestTrip;
  submit: (v: RequestTrip) => void;
  busy: boolean;
  error: string;
}) {
  const [origin, setOrigin] = useState(initial?.origin);
  const [destination, setDestination] = useState(initial?.destination);
  const [load, setLoad] = useState(String(initial?.load ?? ""));
  const [interval, setInterval] = useState(initial?.interval ?? 25);
  const [departure, setDeparture] = useState(initial?.departure ?? "");
  const [warning, setWarning] = useState("");
  const zone = origin?.zone ?? "America/Chicago";
  const local = departure || inputDate(initialDeparture(), zone);
  return (
    <form
      className="trip-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!origin || !destination) {
          setWarning("Choose an origin and destination from the suggestions.");
          return;
        }
        setWarning("");
        submit({
          origin,
          destination,
          load: Number(load),
          interval,
          departure: local,
          demo: false,
        });
      }}
    >
      <fieldset disabled={busy}>
        <div className="cities">
          <CityInput
            label="Origin"
            value={origin}
            change={(v) => {
              setOrigin(v);
              setWarning("");
            }}
          />
          <button
            type="button"
            aria-label="Swap cities"
            className="icon swap"
            disabled={!origin || !destination}
            onClick={() => {
              setOrigin(destination);
              setDestination(origin);
              setDeparture("");
            }}
          >
            <ArrowDownUp />
          </button>
          <CityInput
            label="Destination"
            value={destination}
            change={(v) => {
              setDestination(v);
              setWarning("");
            }}
          />
        </div>
        <label>
          Departure time{" "}
          <small>
            {origin ? zone.replaceAll("_", " ") : "Origin local time"}
          </small>
          <input
            type="datetime-local"
            min={inputDate(Date.now() / 1000 - 60, zone)}
            max={inputDate(Date.now() / 1000 + 5 * 86400, zone)}
            value={local}
            required
            onChange={(e) => setDeparture(e.target.value)}
          />
        </label>
        <label>
          Load weight
          <span className="field">
            <input
              required
              type="number"
              inputMode="numeric"
              placeholder="Enter load"
              min="0"
              max="200000"
              step="1"
              value={load}
              onChange={(e) => setLoad(e.target.value)}
            />
            lb
          </span>
        </label>
        <div>
          <label>Checkpoint interval</label>
          <IntervalPicker value={interval} onChange={setInterval} />
        </div>
        {(warning || error) && (
          <p role="alert" className="error">
            {warning || error}
          </p>
        )}
        <button className="primary wide" type="submit">
          {busy ? (
            <>
              <LoaderCircle className="spin" />
              Checking routes and weather…
            </>
          ) : (
            <>
              Compare routes <ArrowRight />
            </>
          )}
        </button>
        <button
          className="link wide"
          type="button"
          onClick={() =>
            submit({
              ...sample,
              interval,
              load: load ? Number(load) : sample.load,
            })
          }
        >
          Explore sample trip with simulated weather
        </button>
      </fieldset>
    </form>
  );
}
