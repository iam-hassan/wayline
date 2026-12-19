import { CloudSun, Pause, Play, RotateCcw, Truck, Flag } from "lucide-react";
import { clock, day, levels, risks, type Route, type Trip } from "../trip";
import { useEffect, useState } from "react";

export function Timeline({
  trip,
  selected,
  paused,
  hour,
  setHour,
}: {
  trip: Trip;
  selected: Route;
  paused: boolean;
  hour: number;
  setHour: (n: number) => void;
}) {
  const [playing, play] = useState(false);
  useEffect(() => {
    play(false);
  }, [trip, paused]);
  useEffect(() => {
    if (!playing || paused) return;
    if (hour >= 48) {
      play(false);
      return;
    }
    const timer = setTimeout(() => setHour(hour + 1), 880);
    return () => clearTimeout(timer);
  }, [hour, playing, paused, setHour]);
  const ts = trip.departure + 3600 * hour;
  const finished = hour * 3600 >= selected.seconds;
  const status =
    selected.peak === 4
      ? "No Travel"
      : hour === 0
        ? "Departure"
        : finished
          ? "After arrival"
          : "In transit";
  return (
    <div className="timeline float">
      <div className="row between">
        <h3>
          <CloudSun />
          Heatmap forecast
        </h3>
        <span className="time">
          <span className="phase">
            {finished ? <Flag /> : <Truck />}
            {status}
          </span>
          {day(ts, trip.origin.zone)} · {clock(ts, trip.origin.zone, true)}
        </span>
      </div>
      <div className="row scrub">
        <button
          className="play"
          aria-label={playing ? "Pause forecast" : "Play forecast"}
          onClick={() => {
            if (hour === 48) setHour(0);
            play(!playing);
          }}
        >
          {playing ? <Pause /> : hour === 48 ? <RotateCcw /> : <Play />}
        </button>
        <div className="track">
          <input
            aria-label="Forecast hours after departure"
            type="range"
            min={0}
            max={48}
            value={hour}
            aria-valuetext={hour + " hours after departure"}
            onChange={(e) => {
              play(false);
              setHour(+e.target.value);
            }}
            style={{
              background:
                "linear-gradient(to right, var(--blue) " +
                (hour / 48) * 100 +
                "%, #dce3ee 0)",
            }}
          />
          <div className="ticks">
            {Array.from({ length: 9 }, (_, i) => (
              <button
                key={i}
                onClick={() => {
                  play(false);
                  setHour(i * 6);
                }}
                className={hour === i * 6 ? "current" : ""}
              >
                {i ? "+" + i * 6 + "h" : "0h"}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="legend">
        <span className="legend-note">Dots show risk at arrival</span>
        {levels.map((l, i) => (
          <span key={l}>
            <i style={{ background: risks[i] }} />
            {l}
          </span>
        ))}
      </div>
    </div>
  );
}
