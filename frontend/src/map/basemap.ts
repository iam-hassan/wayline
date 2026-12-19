import L from "leaflet";
import {
  leafletLayer,
  PolygonSymbolizer,
  LineSymbolizer,
  CenteredTextSymbolizer,
  type PaintRule,
  type LabelRule,
} from "protomaps-leaflet";

const paintRules: PaintRule[] = [
  {
    dataLayer: "landcover",
    symbolizer: new PolygonSymbolizer({ fill: "#d7ebd9" }),
    filter: (_, f) =>
      ["wood", "grass", "forest"].includes(String(f.props.class)),
  },
  {
    dataLayer: "landuse",
    symbolizer: new PolygonSymbolizer({ fill: "#ebece8" }),
    filter: (_, f) =>
      ["residential", "retail", "industrial"].includes(String(f.props.class)),
  },
  { dataLayer: "park", symbolizer: new PolygonSymbolizer({ fill: "#d7ebd4" }) },
  {
    dataLayer: "waterway",
    symbolizer: new LineSymbolizer({ color: "#add5f5", width: 1.15 }),
  },
  {
    dataLayer: "water",
    symbolizer: new PolygonSymbolizer({ fill: "#afd7f7" }),
  },
  {
    dataLayer: "transportation",
    symbolizer: new LineSymbolizer({ color: "#dedfd9", width: 1 }),
    filter: (z, f) =>
      z > 9 || ["secondary", "tertiary"].includes(String(f.props.class)),
  },
  {
    dataLayer: "transportation",
    symbolizer: new LineSymbolizer({ color: "#cdd1ce", width: 1.3 }),
    filter: (_, f) => f.props.class === "primary",
  },
  {
    dataLayer: "transportation",
    symbolizer: new LineSymbolizer({ color: "#d2c9bb", width: 2.5 }),
    filter: (_, f) => ["motorway", "trunk"].includes(String(f.props.class)),
  },
  {
    dataLayer: "transportation",
    symbolizer: new LineSymbolizer({ color: "#fffdf2", width: 1.4 }),
    filter: (_, f) => ["motorway", "trunk"].includes(String(f.props.class)),
  },
  {
    dataLayer: "boundary",
    symbolizer: new LineSymbolizer({
      dash: [5, 3],
      color: "#a2a3ad",
      width: 1.25,
    }),
    filter: (_, f) => Number(f.props.admin_level) <= 4,
  },
];
const labelRules: LabelRule[] = [
  {
    dataLayer: "place",
    filter: (z, f) => f.props.class === "state" && z < 9,
    symbolizer: new CenteredTextSymbolizer({
      font: "600 13px Inter",
      textTransform: "uppercase",
      letterSpacing: 2,
      fill: "#8a909d",
      stroke: "#ffffffaa",
      width: 1.4,
    }),
  },
  {
    dataLayer: "place",
    filter: (z, f) =>
      f.props.class === "city" && (+String(f.props.rank) <= 7 || z >= 7),
    symbolizer: new CenteredTextSymbolizer({
      font: (z) => (z < 7 ? "550 10px Inter" : "580 13px Inter"),
      fill: "#515e72",
      stroke: "#ffffff",
      width: 2,
    }),
  },
  {
    dataLayer: "place",
    filter: (z, f) =>
      z >= 9 &&
      (f.props.class === "town" || (z >= 10 && f.props.class === "village")),
    symbolizer: new CenteredTextSymbolizer({
      font: "490 11px Inter",
      fill: "#697483",
      stroke: "#ffffff",
      width: 1.65,
    }),
  },
  {
    dataLayer: "water_name",
    filter: (_, f) => f.props.class === "lake",
    symbolizer: new CenteredTextSymbolizer({
      font: "italic 12px Inter",
      fill: "#437ea3",
    }),
  },
];
const osm =
  '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>';
export async function basemap(signal: AbortSignal): Promise<L.Layer> {
  try {
    const response = await fetch("https://tiles.openfreemap.org/planet", {
      signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
    });
    const { tiles } = await response.json();
    const layer = leafletLayer({
      sources: { "": { url: tiles[0], levelDiff: 0, maxDataZoom: 14 } },
      paintRules,
      labelRules,
      devicePixelRatio: Math.min(1.5, Math.max(1.25, window.devicePixelRatio)),
      backgroundColor: "#f7f7f2",
      attribution:
        '<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · ' +
        osm,
    });
    if (!(layer instanceof L.GridLayer))
      throw new Error("Unable to initialize vector layer");
    return layer;
  } catch {
    return L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: osm,
    });
  }
}
