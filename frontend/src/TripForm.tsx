import { useState } from "react";
import { ArrowDownUp, ArrowRight, LoaderCircle } from "lucide-react";
import { initialDeparture, inputDate, sample, type RequestTrip } from "./trip";
import { IntervalPicker } from "./ui";
import { CityInput } from "./CityInput";

export function TripForm({
  initial,
  submit,
  busy,
  error,
  clearError,
  adjusted,
}: {
  initial?: RequestTrip;
  submit: (v: RequestTrip) => void;
  busy: boolean;
  error: string;
  clearError: () => void;
  adjusted: boolean;
}) {
  const [origin, setOrigin] = useState(initial?.origin);
  const [destination, setDestination] = useState(initial?.destination);
  const [load, setLoad] = useState(String(initial?.load ?? ""));
  const [interval, setInterval] = useState(initial?.interval ?? 25);
  const [defaultTime] = useState(initialDeparture);
  const [departure, setDeparture] = useState(initial?.departure);
  const [warning, setWarning] = useState("");
  const zone = origin?.zone ?? "America/Chicago";
  const local = departure ?? inputDate(defaultTime, zone);
  function changed() {
    setWarning("");
    if (error) clearError();
  }
  function validLoad() {
    const weight = Number(load);
    if (!Number.isInteger(weight) || weight < 0 || weight > 200000) {
      setWarning("Enter a whole load weight from 0 to 200,000 lb.");
      return false;
    }
    return true;
  }
  return (
    <form
      className="trip-form"
      onChange={changed}
      onSubmit={(e) => {
        e.preventDefault();
        if (!origin || !destination) {
          setWarning("Choose an origin and destination from the suggestions.");
          return;
        }
        if (!validLoad()) return;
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
              changed();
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
              changed();
            }}
          >
            <ArrowDownUp />
          </button>
          <CityInput
            label="Destination"
            value={destination}
            change={(v) => {
              setDestination(v);
              changed();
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
        {adjusted && departure === initial?.departure && (
          <small role="status">
            The previous departure has passed. We selected the next available
            time.
          </small>
        )}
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
          <IntervalPicker
            value={interval}
            onChange={(n) => {
              changed();
              setInterval(n);
            }}
          />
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
          onClick={() => {
            if (!validLoad()) return;
            setWarning("");
            submit({
              ...sample,
              interval,
              load: load ? Number(load) : sample.load,
            });
          }}
        >
          Explore sample trip with simulated weather
        </button>
      </fieldset>
    </form>
  );
}
