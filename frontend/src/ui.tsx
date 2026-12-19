import { useEffect, useRef, type ReactNode } from "react";
import {
  X,
  ShieldCheck,
  TriangleAlert,
  Wind,
  CloudRain,
  Snowflake,
} from "lucide-react";
import { levels, risks, type Checkpoint, type Interval } from "./trip";

export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal-body">
        <div className="row between">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Risk({ level }: { level: number }) {
  return (
    <span className={"risk level" + level}>
      <i style={{ background: risks[level] }} />
      {levels[level]}
      {level !== 4 ? " risk" : ""}
    </span>
  );
}
export function Conditions({ point }: { point: Checkpoint }) {
  return (
    <div className="conditions">
      <span>
        <Wind aria-label="Wind" role="img" />
        {+point.wind.toFixed(2)} mph
      </span>
      <span>
        <CloudRain aria-label="Rain" role="img" />
        {point.rain} in/h
      </span>
      <span>
        <Snowflake aria-label="Snow" role="img" />
        {point.snow} in/h
      </span>
    </div>
  );
}
export function IntervalPicker({
  value,
  onChange,
}: {
  value: Interval;
  onChange: (v: Interval) => void;
}) {
  return (
    <div className="segments">
      {([10, 25, 50] as const).map((n) => (
        <button
          type="button"
          key={n}
          aria-pressed={n === value}
          onClick={() => onChange(n)}
        >
          {n} mi
        </button>
      ))}
    </div>
  );
}
export function Guide() {
  return (
    <div className="guide">
      <p>
        Every checkpoint uses the worst of wind, rain and snow at the truck’s
        estimated arrival. The map heatmap shows all locations at one forecast
        time.
      </p>
      <table>
        <thead>
          <tr>
            <th>Risk</th>
            <th>
              Wind
              <br />
              mph
            </th>
            <th>
              Rain
              <br />
              in/hr
            </th>
            <th>
              Snow
              <br />
              in/hr
            </th>
          </tr>
        </thead>
        <tbody>
          {[
            ["<25", "<0.10", "<0.5"],
            ["25–<35", "0.10–<0.25", "0.5–<1"],
            ["35–<45", "0.25–<0.50", "1–<2"],
            ["45–<55", "0.50–1", "2–3"],
            ["≥55", ">1", ">3"],
          ].map((row, i) => (
            <tr key={i}>
              <th>
                <i style={{ background: risks[i] }} />
                {levels[i]}
              </th>
              {row.map((v) => (
                <td key={v}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <h3>
        <TriangleAlert /> Load restrictions
      </h3>
      <p>
        Above 30,000 lb, winds of 45 mph or more mean No Travel. Above 40,000
        lb, winds from 35 to under 45 mph mean Severe.
      </p>
      <h3>
        <ShieldCheck /> How routes are ranked
      </h3>
      <p>
        We exclude No Travel routes, then compare severe miles, high miles,
        distance-weighted average risk and drive time, in that order. Each
        stretch uses the nearest checkpoint.
      </p>
      <p>
        Planning estimate only. Check road closures, truck restrictions and
        official alerts before driving. Times exclude rest stops and live
        traffic.
      </p>
      <small>
        Truck routes by{" "}
        <a
          href="https://valhalla.openstreetmap.de/"
          target="_blank"
          rel="noreferrer"
        >
          Valhalla
        </a>{" "}
        using OpenStreetMap. City data adapted from{" "}
        <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">
          GeoNames
        </a>{" "}
        (
        <a
          href="https://creativecommons.org/licenses/by/4.0/"
          target="_blank"
          rel="noreferrer"
        >
          CC BY 4.0
        </a>
        ). Live weather and additional city results by{" "}
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
          Open-Meteo
        </a>
        .
      </small>
    </div>
  );
}
