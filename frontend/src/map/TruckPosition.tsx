import L from "leaflet";
import { Truck } from "lucide-react";
import { useLayoutEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { reduceMotion, type Route } from "../trip";

// Look up a time on the actual road, including turns between checkpoints.
export function positionAt(route: Route, seconds: number): L.LatLngTuple {
  const { geometry, elapsedSeconds } = route;
  let start = 0;
  let end = geometry.length - 1;
  while (end - start > 1) {
    const mid = Math.floor((start + end) / 2);
    if (elapsedSeconds[mid] < seconds) start = mid;
    else end = mid;
  }
  const span = elapsedSeconds[end] - elapsedSeconds[start];
  const t = span ? (seconds - elapsedSeconds[start]) / span : 1;
  const [lat, lon] = geometry[start];
  const [nextLat, nextLon] = geometry[end];
  return [lat + (nextLat - lat) * t, lon + (nextLon - lon) * t];
}

type Props = { map: L.Map; route: Route; hour: number; color: string };

export function TruckPosition({ map, route, hour, color }: Props) {
  const host = useMemo(() => document.createElement("div"), []);
  const marker = useMemo(
    () =>
      L.marker(route.geometry[0], {
        icon: L.divIcon({
          html: host,
          className: "vehicle",
          iconSize: [32, 32],
        }),
        keyboard: false,
        interactive: false,
        zIndexOffset: 1100,
      }),
    [route, host],
  );
  const last = useRef(hour);
  useLayoutEffect(() => {
    marker.addTo(map);
    return () => {
      marker.remove();
    };
  }, [map, marker]);

  useLayoutEffect(() => {
    const previous = last.current;
    last.current = hour;
    const target = Math.min(route.seconds, hour * 3600);
    const start = previous * 3600;
    const move =
      hour === previous + 1 && start < route.seconds && !reduceMotion();
    const duration = move ? (560 * (target - start)) / 3600 : 0;
    const began = performance.now();
    let frame: number;
    const draw = (now: number) => {
      const progress = duration
        ? Math.min(1, Math.max(0, now - began) / duration)
        : 1;
      const seconds = start + (target - start) * progress;
      marker.setLatLng(positionAt(route, seconds));
      marker.setOpacity(seconds > 0 && seconds < route.seconds ? 1 : 0);
      if (progress < 1) frame = requestAnimationFrame(draw);
    };
    draw(began);
    return () => cancelAnimationFrame(frame);
  }, [marker, route, hour]);
  return createPortal(
    <span className="truck-position" style={{ backgroundColor: color }}>
      <Truck />
    </span>,
    host,
  );
}
