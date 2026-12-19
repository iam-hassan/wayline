import { CloudSun, Pause, Play } from "lucide-react";
import { clock, day, levels, risks, type Trip } from "../trip";
import { useEffect, useState } from "react";

export function Timeline({
  trip,
  hour,
  setHour,
}: {
  trip: Trip;
  hour: number;
  setHour: (n: number) => void;
}) {
  const [playing, play] = useState(false);
  useEffect(() => {
    if (!playing) return;
    if (hour >= 48) {
      play(false);
      return;
    }
    const timer = setTimeout(() => setHour(hour + 1), 620);
    return () => clearTimeout(timer);
  }, [hour, playing, setHour]);
  const ts = trip.departure + 3600 * hour;
  return (
    <div className="timeline float">
      <div className="row between">
        <h3>
          <CloudSun />
          Heatmap forecast
        </h3>
        <span className="time">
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
          {playing ? <Pause /> : <Play />}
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
