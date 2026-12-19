import L from "leaflet";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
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
  clock,
  colors,
  day,
  duration,
  risks,
  type Checkpoint,
  type Route,
  type Trip,
} from "../trip";
import { Risk, Conditions } from "../ui";
import { Timeline } from "./Timeline";
import { heatmap } from "./heatmap";

type Props = {
  trip: Trip;
  selected: Route;
  select: (r: Route) => void;
  point: Checkpoint | null;
  inspect: (pt: Checkpoint | null) => void;
  full: boolean;
  expand: () => void;
};

function WeatherLayer({
  map,
  trip,
  hour,
}: {
  map: L.Map;
  trip: Trip;
  hour: number;
}) {
  const grid = useMemo(() => heatmap(trip), [trip]);
  const layer = useMemo(
    () => L.imageOverlay("", grid.area, { className: "weather-layer" }),
    [grid],
  );
  useEffect(() => {
    layer.addTo(map);
    return () => {
      layer.remove();
    };
  }, [map, layer]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => layer.setUrl(grid.render(hour)));
    return () => cancelAnimationFrame(frame);
  }, [layer, grid, hour]);
  return null;
}

function marker(
  point: Pick<Checkpoint, "lat" | "lon">,
  map: L.Map,
  className: string,
) {
  const el = document.createElement("div");
  const icon = L.divIcon({ html: el, iconSize: [0, 0], className });
  const item = L.marker([point.lat, point.lon], {
    icon,
    keyboard: false,
    interactive: false,
  }).addTo(map);
  return { el, item };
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
  const [popup, setPopup] = useState<HTMLElement>();
  useLayoutEffect(() => {
    if (!point) {
      setPopup(undefined);
      return;
    }
    const popup = L.popup({
      closeButton: false,
      autoPanPaddingTopLeft: [18, 80],
      autoPanPaddingBottomRight: [18, 176],
      offset: [0, -10],
      minWidth: 240,
      maxWidth: 290,
    });
    const el = document.createElement("div");
    popup.setLatLng([point.lat, point.lon]).setContent(el).openOn(map);
    setPopup(el);
    const close = () => inspect(null);
    map.on("popupclose", close);
    return () => {
      map.off("popupclose", close);
      popup.remove();
    };
  }, [map, point, inspect]);
  useLayoutEffect(() => {
    if (popup)
      map.eachLayer((l) => {
        if (l instanceof L.Popup) l.update();
      });
  }, [map, popup]);
  if (!anchors || anchors.all.length !== trip.routes.length) return null;
  return (
    <>
      {trip.routes.map((r, i) =>
        createPortal(
          <button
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
      {popup &&
        point &&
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
              ETA {day(trip.departure + point.elapsed, trip.origin.zone)} ·{" "}
              {clock(trip.departure + point.elapsed, trip.origin.zone, true)}
            </p>
            <Conditions point={point} />
          </div>,
          popup,
        )}
    </>
  );
}

function Roads(props: Props & { map: L.Map }) {
  const { map, trip, selected, select, inspect } = props;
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
      L.polyline(r.geometry, {
        weight,
        color,
        opacity: active ? 1 : 0.88,
        interactive: false,
      }).addTo(layer);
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
  const { trip, full, expand, inspect } = props;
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
    <section className="map" aria-label="Trip map">
      <div className="canvas" ref={container} />
      {map && visible && <WeatherLayer map={map} trip={trip} hour={hour} />}
      {map && <Roads {...props} map={map} />}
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
      {visible && <Timeline trip={trip} hour={hour} setHour={setHour} />}
    </section>
  );
}
