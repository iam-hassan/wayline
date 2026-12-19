import {
  ArrowLeft,
  Bookmark,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Clock3,
  Flag,
  MapPin,
  Pencil,
  ShieldCheck,
  TriangleAlert,
  Weight,
} from "lucide-react";
import {
  checkpointZone,
  clock,
  day,
  duration,
  colors,
  levels,
  risks,
  explanation,
  type Route,
  type Trip,
  type Interval,
  type Checkpoint,
} from "./trip";
import { RouteProfile } from "./RouteProfile";
import { Conditions, Risk } from "./ui";

type Props = {
  trip: Trip;
  selected: Route;
  point: Checkpoint | null;
  select: (r: Route) => void;
  details: boolean;
  open: (v: boolean) => void;
  edit: () => void;
  save: () => void;
  saved: boolean;
  interval: (n: Interval) => void;
  inspect: (pt: Checkpoint) => void;
};
export default function Routes({
  trip,
  selected,
  point,
  select,
  details,
  open,
  edit,
  save,
  saved,
  interval,
  inspect,
}: Props) {
  const { origin, destination, departure, load, routes } = trip;
  if (details)
    return (
      <div className="sidebar-content detail">
        <button className="link" onClick={() => open(false)}>
          <ArrowLeft /> Route options
        </button>
        <div className="row between">
          <h2>{selected.name}</h2>
          <Risk level={selected.peak} />
        </div>
        <div className="muted">
          {duration(selected.seconds)} · {selected.miles.toFixed(1)} mi · Arrive{" "}
          {day(departure + selected.seconds, destination.zone)},{" "}
          {clock(departure + selected.seconds, destination.zone, true)}
        </div>
        <div className="rationale">
          <b>{selected.recommended ? "Why this route?" : "Route comparison"}</b>
          <p>{explanation(selected, routes)}</p>
          <div className="bar">
            {selected.exposure.map((m, i) => (
              <div key={i} style={{ flex: m, background: risks[i] }} />
            ))}
          </div>
          <div className="breakdown">
            {selected.exposure.map(
              (m, i) =>
                m > 0 && (
                  <span key={i}>
                    <i style={{ background: risks[i] }} />
                    {levels[i]} · {+m.toFixed(1)} mi
                  </span>
                ),
            )}
          </div>
          <small>Average risk {selected.average.toFixed(2)} / 4</small>
        </div>
        <h3>Checkpoints ({selected.points.length})</h3>
        <p className="muted">
          Forecast at arrival ·{" "}
          {origin.zone === destination.zone
            ? "Times in " + origin.zone.replaceAll("_", " ")
            : "Times follow the origin clock until the final stop, shown in local time."}
        </p>
        {selected.points.map((p, i) => {
          const zone = checkpointZone(trip, selected, p);
          return (
            <button
              className="stop"
              aria-pressed={point === p}
              key={i}
              onClick={() => inspect(p)}
            >
              <div className="row between">
                <b>
                  {i === 0
                    ? "Origin"
                    : i === selected.points.length - 1
                      ? "Destination"
                      : "Mile " + p.mile}
                </b>
                <Risk level={p.risk} />
              </div>
              <div className="row muted">
                <Clock3 />
                {day(departure + p.elapsed, zone)} ·{" "}
                {clock(departure + p.elapsed, zone, true)}
              </div>
              <Conditions point={p} />
              {p.loadAdjusted && (
                <small>
                  Risk increased by the {load.toLocaleString("en-US")} lb load
                </small>
              )}
            </button>
          );
        })}
      </div>
    );

  return (
    <div className="sidebar-content">
      <section className="overview">
        <div className="row between">
          <h2>Trip details</h2>
          <div className="row">
            <button className="edit" onClick={edit}>
              <Pencil />
              Edit trip
            </button>
            <button
              className={"icon save" + (saved ? " saved" : "")}
              aria-label={saved ? "Unsave trip" : "Save trip"}
              title={saved ? "Unsave trip" : "Save trip"}
              aria-pressed={saved}
              onClick={save}
            >
              <Bookmark fill={saved ? "currentColor" : "none"} />
            </button>
          </div>
        </div>
        <div className="locations">
          <div>
            <span className="start-dot" />
            <strong>{origin.name}</strong>
          </div>
          <div>
            <MapPin fill="currentColor" />
            <strong>{destination.name}</strong>
          </div>
        </div>
        <div className="trip-spec">
          <div>
            <CalendarDays />
            <div>
              <small>Departure</small>
              <b>
                {day(departure, origin.zone)},{" "}
                {clock(departure, origin.zone, true)}
              </b>
            </div>
          </div>
          <div>
            <Weight />
            <div>
              <small>Load weight</small>
              <b>{load.toLocaleString("en-US")} lb</b>
            </div>
          </div>
        </div>
      </section>
      <section className="routes">
        <div className="row between">
          <h2>Route options</h2>
          <label className="interval">
            {trip.interval} mi intervals <ChevronDown />
            <select
              aria-label="Checkpoint interval"
              value={trip.interval}
              onChange={(e) => interval(+e.target.value as Interval)}
            >
              {[10, 25, 50].map((n) => (
                <option key={n} value={n}>
                  {n} mi intervals
                </option>
              ))}
            </select>
          </label>
        </div>
        {routes[0].peak === 4 && (
          <div className="error">
            No route recommended. All options have No Travel conditions. Try a
            different departure.
          </div>
        )}
        {routes.length < 3 && (
          <p role="status">
            Only {routes.length} distinct truck{" "}
            {routes.length === 1 ? "route" : "routes"} available for this trip.
          </p>
        )}
        {routes.map((r, i) => {
          const active = selected === r;
          const arrival = departure + r.seconds;
          const nextDay =
            day(arrival, destination.zone) !== day(departure, origin.zone);
          return (
            <article
              key={r.id}
              style={{ "--route": colors[i] } as React.CSSProperties}
              className={"option" + (active ? " active" : "")}
            >
              <button
                className="route-main"
                aria-pressed={active}
                onClick={() => select(r)}
              >
                <span className="row between">
                  <span className="row route-name">
                    <span className="swatch" style={{ color: colors[i] }} />
                    {r.name}
                  </span>
                  {r.recommended ? (
                    <span className="recommend">
                      <ShieldCheck />
                      Recommended
                    </span>
                  ) : r.peak === 4 ? (
                    <span className="blocked">
                      <TriangleAlert />
                      No Travel
                    </span>
                  ) : r.seconds ===
                    Math.min(...routes.map((x) => x.seconds)) ? (
                    <span className="speed">
                      <Clock3 />
                      Fastest
                    </span>
                  ) : null}
                </span>
                <span className="metrics">
                  <strong>{duration(r.seconds)}</strong>
                  <span>{Math.round(r.miles)} mi</span>
                  <Risk level={r.peak} />
                </span>
              </button>
              <RouteProfile
                route={r}
                trip={trip}
                inspect={(p) => {
                  select(r);
                  inspect(p);
                }}
              />
              <div className="route-end">
                <span className="arrival">
                  <Flag />
                  ETA {nextDay ? day(arrival, destination.zone) + " " : ""}
                  {clock(arrival, destination.zone, true)}
                </span>
                <button
                  className="view"
                  onClick={() => {
                    select(r);
                    open(true);
                  }}
                  aria-label={"View details for " + r.name}
                >
                  View details
                  <ChevronRight />
                </button>
              </div>
            </article>
          );
        })}
        <p className="note">
          {trip.demo
            ? "Simulated weather · Select a segment to see conditions at arrival."
            : "Forecast by Open-Meteo · Updated " +
              clock(trip.generated, origin.zone, true) +
              ". Drive times exclude stops and traffic."}
        </p>
      </section>
    </div>
  );
}
