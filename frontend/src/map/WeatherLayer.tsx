import L from "leaflet";
import { useEffect, useMemo } from "react";
import type { Trip } from "../trip";
import { heatmap } from "./heatmap";

// Leaflet handles projection, pan and zoom. Draw into two reusable canvases so
// playback can blend consecutive hours without PNG encoding or image loads.
function createLayer(trip: Trip) {
  const grid = heatmap(trip);
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 " + grid.width + " " + grid.height);
  svg.setAttribute("preserveAspectRatio", "none");
  const box = document.createElementNS(ns, "foreignObject");
  box.setAttribute("width", "100%");
  box.setAttribute("height", "100%");
  svg.append(box);
  const overlay = L.svgOverlay(svg, grid.area, { className: "weather-layer" });
  const frames = [
    document.createElement("canvas"),
    document.createElement("canvas"),
  ];
  for (const canvas of frames) {
    canvas.width = grid.width;
    canvas.height = grid.height;
    box.append(canvas);
  }
  let current = 0;
  return {
    overlay,
    draw(hour: number) {
      const next = 1 - current;
      const target = frames[next];
      grid.render(hour, target.getContext("2d")!);
      frames[current].style.opacity = "0";
      target.style.opacity = "1";
      current = next;
      svg.dataset.hour = String(hour);
    },
  };
}

export function WeatherLayer({
  map,
  trip,
  hour,
}: {
  map: L.Map;
  trip: Trip;
  hour: number;
}) {
  const layer = useMemo(() => createLayer(trip), [trip]);
  useEffect(() => {
    layer.overlay.addTo(map);
    return () => {
      layer.overlay.remove();
    };
  }, [map, layer]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => layer.draw(hour));
    return () => cancelAnimationFrame(frame);
  }, [layer, hour]);
  return null;
}
