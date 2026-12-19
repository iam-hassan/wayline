import L from "leaflet";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Crosshair,
  Layers,
  Maximize,
  Minimize,
  Minus,
  Plus,
  Truck,
  MapPin,
  Navigation,
  X,
} from "lucide-react";
import {
  checkpointZone,
  clock,
  colors,
  day,
  duration,
  risks,
  reduceMotion,
  type Checkpoint,
  type Route,
  type Trip,
} from "../trip";
import { Risk, Conditions } from "../ui";
import { Timeline } from "./Timeline";
import { WeatherLayer } from "./WeatherLayer";
import { positionAt, TruckPosition } from "./TruckPosition";

type Props = {
  trip: Trip;
  selected: Route;
  select: (r: Route) => void;
  point: Checkpoint | null;
  inspect: (pt: Checkpoint | null) => void;
  full: boolean;
  paused: boolean;
  expand: () => void;
};

function marker(
  point: Pick<Checkpoint, "lat" | "lon">,
  map: L.Map,
  className: string,
) {
  const el = document.createElement("div");
  // A click on a portal button must not also count as a map click (which closes popups).
  L.DomEvent.disableClickPropagation(el);
  const icon = L.divIcon({ html: el, iconSize: [0, 0], className });
  const item = L.marker([point.lat, point.lon], {
    icon,
    keyboard: false,
    interactive: false,
  }).addTo(map);
  return { el, item, initial: item.getLatLng() };
}
// Preserve each label's preferred location when possible. On shared roads
// slide it along its route until the actual button bounds clear earlier labels.
function spaceLabels(
  map: L.Map,
  routes: Route[],
  anchors: ReturnType<typeof marker>[],
) {
  const occupied: L.Bounds[] = [];
  const labels = anchors.map(({ el }) => {
    const rect = el.firstElementChild!.getBoundingClientRect();
    const parent = el.getBoundingClientRect();
    return {
      size: L.point(rect.width + 10, rect.height + 14),
      offset: L.point(rect.left - parent.left, rect.top - parent.top),
    };
  });
  anchors.forEach(({ item, initial }, i) => {
    const { size, offset } = labels[i];
    const route = routes[i];
    const candidates = [initial];
    for (let step = 1; step <= 6; step++) {
      for (const direction of [1, -1]) {
        const fraction = 0.5 + direction * step * 0.05;
        candidates.push(L.latLng(positionAt(route, route.seconds * fraction)));
      }
    }
    for (const pos of candidates) {
      const corner = map.latLngToContainerPoint(pos).add(offset);
      const box = L.bounds(corner, corner.add(size));
      if (occupied.some((other) => other.intersects(box))) continue;
      item.setLatLng(pos);
      occupied.push(box);
      return;
    }
    item.setLatLng(initial);
  });
}
function Callouts({
  map,
  trip,
  selected,
  select,
  point,
  inspect,
}: Props & { map: L.Map }) {
  const stops = selected.points;
  const zone = checkpointZone(trip, selected, point);
  const [anchors, setAnchors] = useState<{
    all: ReturnType<typeof marker>[];
    start: ReturnType<typeof marker>;
    end: ReturnType<typeof marker>;
  }>();
  useLayoutEffect(() => {
    const all = trip.routes.map((r, i) => {
      const fraction = i === 0 ? 0.5 : i === 1 ? 0.57 : 0.43;
      const [lat, lon] =
        r.geometry[Math.floor((r.geometry.length - 1) * fraction)];
      const anchor =
        r.points.length > 5
          ? r.points[Math.floor((r.points.length - 1) * fraction)]
          : { lat, lon };
      return marker(anchor, map, "route-anchor");
    });
    const start = marker(stops[0], map, "endpoint");
    const end = marker(stops.at(-1)!, map, "endpoint");
    setAnchors({ all, start, end });
    return () => {
      for (const a of [...all, start, end]) a.item.remove();
    };
  }, [map, trip, stops]);
  useLayoutEffect(() => {
    if (
      !anchors ||
      anchors.all.length !== trip.routes.length ||
      !anchors.start.el.isConnected
    )
      return;
    const place = () => spaceLabels(map, trip.routes, anchors.all);
    place();
    map.on("zoomend resize", place);
    return () => {
      map.off("zoomend resize", place);
    };
  }, [map, trip, anchors]);
  const [content] = useState(() => document.createElement("div"));
  useLayoutEffect(() => {
    if (!point) return;
    const popup = L.popup({
      closeButton: false,
      autoPan: false,
      offset: [0, -10],
      minWidth: 190,
      maxWidth: 290,
    })
      .setLatLng([point.lat, point.lon])
      .setContent(content)
      .openOn(map);

    // Leaflet's default padding does not account for our floating controls.
    // Measure after React has populated the portal, including load warnings.
    let restore: (() => void) | undefined;
    function reveal() {
      if (!map.hasLayer(popup)) return;
      const area = map.getContainer().parentElement!;
      const bounds = area.getBoundingClientRect();
      const summary =
        area.querySelector(".map-summary") ??
        area.querySelector(".heat-toggle");
      const timeline = area.querySelector(".timeline");
      const tools = area.querySelector(".map-tools")!.getBoundingClientRect();
      const top = (summary?.getBoundingClientRect().bottom ?? bounds.top) + 10;
      const bottom =
        (timeline?.getBoundingClientRect().top ?? bounds.bottom) - 8;
      const left = bounds.left + 10;
      const right = tools.left - 8;
      popup.options.maxWidth = Math.max(190, Math.min(290, right - left - 36));
      popup.options.minWidth = Math.min(240, popup.options.maxWidth);
      popup.update();
      const box = popup.getElement()!.getBoundingClientRect();
      const x = Math.min(
        Math.max(box.left, left),
        Math.max(left, right - box.width),
      );
      const y = Math.min(
        Math.max(box.top, top),
        Math.max(top, bottom - box.height),
      );
      const dx = Math.round(box.left - x),
        dy = Math.round(box.top - y);
      if (dx || dy) {
        const zoom = map.getZoom();
        map.panBy([dx, dy], { animate: false });
        const center = map.getCenter();
        // Undo only our automatic shift, never a subsequent pan or zoom.
        restore = () => {
          if (
            map.getPane("mapPane") &&
            map.getZoom() === zoom &&
            center.equals(map.getCenter())
          )
            map.panBy([-dx, -dy], { animate: false });
        };
      }
    }
    const close = () => inspect(null);
    let frame: number;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(reveal);
    };
    map.on("popupclose", close);
    map.on("resize viewreset zoomend", schedule);
    reveal();
    return () => {
      cancelAnimationFrame(frame);
      map.off("resize viewreset zoomend", schedule);
      map.off("popupclose", close);
      popup.remove();
      restore?.();
    };
  }, [map, point, inspect, content]);
  if (!anchors || anchors.all.length !== trip.routes.length) return null;
  return (
    <>
      {trip.routes.map((r, i) =>
        createPortal(
          <button
            aria-pressed={selected === r}
            aria-label={"Select " + r.name + ", " + duration(r.seconds)}
            onClick={() => select(r)}
            className={"callout c" + i + (selected === r ? " chosen" : "")}
            style={{ "--color": colors[i] } as React.CSSProperties}
          >
            <Truck />
            {duration(r.seconds)}
          </button>,
          anchors.all[i].el,
          r.name,
        ),
      )}
      {createPortal(
        <button
          aria-label={"Origin conditions in " + trip.origin.name}
          className="location-marker origin"
          onClick={() => inspect(stops[0])}
        >
          <span>{trip.origin.name.split(",")[0]}</span>
          <div>
            <Navigation />
          </div>
        </button>,
        anchors.start.el,
      )}
      {createPortal(
        <button
          aria-label={"Destination conditions in " + trip.destination.name}
          className="location-marker destination"
          onClick={() => inspect(stops.at(-1)!)}
        >
          <div>
            <MapPin />
          </div>
          <span>{trip.destination.name.split(",")[0]}</span>
        </button>,
        anchors.end.el,
      )}
      {point &&
        createPortal(
          <div className="checkpoint">
            <div className="row between">
              <b>
                {point === stops[0]
                  ? "Origin"
                  : point === stops.at(-1)
                    ? "Destination"
                    : "Mile " + point.mile}{" "}
                · {selected.name}
              </b>
              <button
                className="icon"
                aria-label="Close checkpoint"
                onClick={() => inspect(null)}
              >
                <X />
              </button>
            </div>
            <Risk level={point.risk} />
            {point.loadAdjusted && (
              <small>
                Risk increased by the {trip.load.toLocaleString("en-US")} lb
                load
              </small>
            )}
            <p>
              ETA {day(trip.departure + point.elapsed, zone)} ·{" "}
              {clock(trip.departure + point.elapsed, zone, true)}
            </p>
            <Conditions point={point} />
          </div>,
          content,
        )}
    </>
  );
}

function Roads(props: Props & { map: L.Map }) {
  const { map, trip, selected, select, inspect, point } = props;
  useEffect(() => {
    if (!point) return;
    const focus = L.circleMarker([point.lat, point.lon], {
      radius: 11,
      color: risks[point.risk],
      weight: 2.5,
      fillOpacity: 0.16,
      interactive: false,
      className: "point-focus",
    }).addTo(map);
    return () => {
      focus.remove();
    };
  }, [map, point]);
  useEffect(() => {
    const layer = L.layerGroup().addTo(map);
    const sorted = [...trip.routes].sort(
      (a, b) => Number(a === selected) - Number(b === selected),
    );
    sorted.forEach((r) => {
      const active = selected === r;
      const color = colors[trip.routes.indexOf(r)];
      const weight = active ? 6 : 4.5;
      L.polyline(r.geometry, {
        weight: weight + 3.5,
        color: "white",
        opacity: 0.97,
        interactive: false,
      }).addTo(layer);
      const road = L.polyline(r.geometry, {
        weight,
        color,
        opacity: active ? 1 : 0.88,
        interactive: false,
      }).addTo(layer);
      if (active && !reduceMotion()) {
        const path = road.getElement();
        path?.animate(
          [
            { strokeWidth: weight + 3, strokeOpacity: 0.4 },
            { strokeWidth: weight, strokeOpacity: 1 },
          ],
          { duration: 450, easing: "ease-out" },
        );
      }
      L.polyline(r.geometry, {
        weight: 14,
        opacity: 0,
        bubblingMouseEvents: false,
      })
        .addTo(layer)
        .on("click", () => select(r));
    });
    sorted.forEach((r) => {
      const active = selected === r;
      for (const p of r.points.slice(1, -1)) {
        const pos: [number, number] = [p.lat, p.lon];
        const small = map.getSize().x < 600;
        const radius = small ? (active ? 4 : 3) : active ? 5.7 : 4.5;
        L.circleMarker(pos, {
          radius: radius + 1.3,
          color: "#12214b",
          opacity: 0.28,
          weight: 1,
          interactive: false,
        }).addTo(layer);
        L.circleMarker(pos, {
          radius,
          color: "white",
          weight: 2,
          fillColor: risks[p.risk],
          fillOpacity: 1,
          interactive: false,
        }).addTo(layer);
        L.circleMarker(pos, {
          radius: 10,
          weight: 0,
          fillOpacity: 0,
          className: "hit-point",
          bubblingMouseEvents: false,
        })
          .addTo(layer)
          .on("click", () => {
            select(r);
            inspect(p);
          });
      }
    });
    return () => {
      layer.remove();
    };
  }, [map, trip, selected, select, inspect]);
  return <Callouts {...props} />;
}

function fit(map: L.Map, trip: Trip) {
  const { x: w, y: h } = map.getSize();
  const bounds = L.latLngBounds(trip.routes.flatMap((r) => r.geometry));
  const compact = w < 640;
  const x = Math.min(w * 0.14, compact ? 60 : 128);
  const y = Math.min(h * 0.14, 110);
  map.fitBounds(bounds, {
    paddingTopLeft: [x, y],
    paddingBottomRight: [x, Math.min(h * 0.38, compact ? 166 : 240)],
    maxZoom: 12,
    animate: false,
  });
}

export default function TripMap(props: Props) {
  const { trip, full, expand, inspect, selected } = props;
  const color = colors[trip.routes.indexOf(selected)];
  const arrival = trip.departure + selected.seconds;
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<L.Map>();
  const [visible, show] = useState(true);
  const [hour, setHour] = useState(0);
  useLayoutEffect(() => {
    const m = L.map(container.current!, {
      zoomControl: false,
      attributionControl: false,
      zoomSnap: 0.1,
      zoomDelta: 1,
      preferCanvas: false,
      scrollWheelZoom: true,
      minZoom: 3,
      maxZoom: 17,
    });
    m.getPane("overlayPane")!.style.isolation = "isolate";
    L.control.attribution({ prefix: false }).addTo(m);
    setMap(m);
    return () => {
      m.remove();
    };
  }, []);
  useEffect(() => {
    if (!map) return;
    const controller = new AbortController();
    let base: L.Layer;
    import("./basemap")
      .then(({ basemap }) => basemap(controller.signal))
      .then((layer) => {
        if (!controller.signal.aborted) base = layer.addTo(map);
      });
    return () => {
      controller.abort();
      base?.remove();
    };
  }, [map]);
  useLayoutEffect(() => {
    if (!map) return;
    const resize = () => {
      map.invalidateSize({ animate: false });
      fit(map, trip);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container.current!);
    return () => observer.disconnect();
  }, [map, trip]);
  useEffect(() => {
    setHour(0);
  }, [trip]);
  return (
    <section
      className={
        trip.origin.lon > trip.destination.lon ? "map westbound" : "map"
      }
      aria-label="Trip map"
    >
      <div className="canvas" ref={container} />
      {map && visible && <WeatherLayer map={map} trip={trip} hour={hour} />}
      {map && <Roads {...props} map={map} />}
      {map && visible && selected.peak !== 4 && (
        <TruckPosition
          key={"truck-" + selected.id}
          map={map}
          hour={hour}
          route={selected}
          color={color}
        />
      )}
      {full && (
        <section
          aria-label="Selected route"
          className="map-summary float"
          key={"summary-" + selected.id}
        >
          <strong>
            <span className="swatch" style={{ color }} />
            {selected.name}
          </strong>
          <span>
            {duration(selected.seconds)} · {Math.round(selected.miles)} mi
          </span>
          <span>
            ETA {day(arrival, trip.destination.zone)} ·{" "}
            {clock(arrival, trip.destination.zone, true)}
          </span>
          <Risk level={selected.peak} />
        </section>
      )}
      <button
        className="float heat-toggle"
        role="switch"
        aria-checked={visible}
        onClick={() => show(!visible)}
      >
        <Layers />
        Weather heatmap
        <span className="switch" />
      </button>
      <div className="map-tools">
        <button
          className="float"
          title={full ? "Exit full map" : "Expand map"}
          aria-label={full ? "Exit full map" : "Expand map"}
          onClick={expand}
        >
          {full ? <Minimize /> : <Maximize />}
        </button>
        <div className="float zoom">
          <button
            title="Zoom in"
            aria-label="Zoom in"
            onClick={() => map?.zoomIn()}
          >
            <Plus />
          </button>
          <button
            title="Zoom out"
            aria-label="Zoom out"
            onClick={() => map?.zoomOut()}
          >
            <Minus />
          </button>
        </div>
        <button
          className="float"
          title="Fit all routes"
          aria-label="Fit all routes"
          onClick={() => {
            inspect(null);
            if (map) fit(map, trip);
          }}
        >
          <Crosshair />
        </button>
      </div>
      {visible && (
        <Timeline
          paused={props.paused}
          selected={selected}
          trip={trip}
          hour={hour}
          setHour={setHour}
        />
      )}
    </section>
  );
}
