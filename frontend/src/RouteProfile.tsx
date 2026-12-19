import { useState } from "react";
import {
  checkpointZone,
  clock,
  levels,
  risks,
  type Checkpoint,
  type Route,
  type Trip,
} from "./trip";

type Props = { route: Route; trip: Trip; inspect: (point: Checkpoint) => void };

// Use midpoint boundaries like the backend exposure calculation, including
// the shorter stretch between the last full interval and the destination.
export function RouteProfile({ route, trip, inspect }: Props) {
  const { points, miles } = route;
  const [preview, setPreview] = useState<Checkpoint>();
  const peak = points.find((p) => p.risk === route.peak)!;
  function nearest(button: HTMLButtonElement, x: number) {
    const bounds = button.getBoundingClientRect();
    const mile = ((x - bounds.left) * miles) / bounds.width;
    return points.reduce((closest, next) =>
      Math.abs(next.mile - mile) < Math.abs(closest.mile - mile)
        ? next
        : closest,
    );
  }
  return (
    <button
      className="profile"
      aria-label={
        "Inspect " +
        levels[peak.risk] +
        " risk at mile " +
        Math.round(peak.mile) +
        " for " +
        route.name
      }
      onPointerMove={(e) => {
        if (e.pointerType === "mouse")
          setPreview(nearest(e.currentTarget, e.clientX));
      }}
      onPointerLeave={() => setPreview(undefined)}
      onFocus={(e) => {
        if (e.target.matches(":focus-visible")) setPreview(peak);
      }}
      onBlur={() => setPreview(undefined)}
      onClick={(e) => {
        setPreview(undefined);
        inspect(e.detail ? nearest(e.currentTarget, e.clientX) : peak);
      }}
    >
      <span
        className="segments-road"
        aria-hidden="true"
        style={{ gap: points.length > 75 ? 0 : undefined }}
      >
        {points.map((p, i) => {
          const span =
            (points[i + 1]?.mile ?? miles) - (points[i - 1]?.mile ?? 0);
          return (
            <span
              key={i}
              className={preview === p ? "preview" : ""}
              style={{ flex: span, backgroundColor: risks[p.risk] }}
            />
          );
        })}
      </span>
      {preview && (
        <span className="profile-preview" aria-hidden="true">
          <i style={{ background: risks[preview.risk] }} />
          Mile {Math.round(preview.mile)} · {levels[preview.risk]} ·{" "}
          {clock(
            trip.departure + preview.elapsed,
            checkpointZone(trip, route, preview),
            true,
          )}
        </span>
      )}
    </button>
  );
}
