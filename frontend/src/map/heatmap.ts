import L from "leaflet";
import type { Trip } from "../trip";

// A fixed Mercator grid keeps the cost of playback independent of screen size.
// Accumulate weighted values before applying colour so shared roads never get
// a higher risk just because two routes pass through the same checkpoint.
const palette = [
  [44, 206, 143, 66],
  [255, 214, 43, 116],
  [255, 132, 36, 141],
  [246, 64, 71, 154],
  [158, 31, 154, 167],
];

export function heatmap(trip: Trip) {
  const points = trip.routes.flatMap((r) => r.points);
  const project = (lat: number, lon: number) =>
    L.CRS.EPSG3857.latLngToPoint(L.latLng(lat, lon), 10);
  const coords = points.map((p) => project(p.lat, p.lon));
  const bounds = L.bounds(coords);
  const scale = 600 / Math.max(bounds.getSize().x, bounds.getSize().y, 1);
  const radius = Math.max(
    18,
    Math.min(
      130,
      (scale * trip.interval * 4.8 * 1.85) /
        Math.cos((points[0].lat * Math.PI) / 180),
    ),
  );
  const pad = radius * 1.5;
  const base = bounds.min!.subtract([pad / scale, pad / scale]);
  const width = Math.ceil(bounds.getSize().x * scale + pad * 2);
  const height = Math.ceil(bounds.getSize().y * scale + pad * 2);
  const unproject = (p: L.Point) => L.CRS.EPSG3857.pointToLatLng(p, 10);
  const area = L.latLngBounds(
    unproject(base),
    unproject(base.add([width / scale, height / scale])),
  );
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(width, height);
  const n = width * height;
  const sums = new Float32Array(n),
    mask = new Float32Array(n),
    values = new Float32Array(n);
  const samples = coords.map((pt, i) => {
    const { x, y } = pt.subtract(base).multiplyBy(scale);
    const indices: number[] = [],
      weights: number[] = [];
    for (
      let j = Math.max(0, Math.floor(y - pad));
      j < Math.min(height, y + pad);
      j++
    ) {
      for (
        let k = Math.max(0, Math.floor(x - pad));
        k < Math.min(width, x + pad);
        k++
      ) {
        const d = ((k - x) ** 2 + (j - y) ** 2) / (radius * radius);
        if (d > 2.2) continue;
        const pixel = j * width + k,
          w = Math.exp(-4 * d);
        indices.push(pixel);
        weights.push(w);
        sums[pixel] += w;
        mask[pixel] = Math.max(mask[pixel], Math.exp(-1.65 * d));
      }
    }
    return {
      indices: new Uint32Array(indices),
      weights: new Float32Array(weights),
      point: points[i],
    };
  });
  function render(hour: number) {
    values.fill(0);
    for (const { indices, weights, point } of samples) {
      const [wind, rain, snow, risk] = point.forecast[hour];
      const v =
        risk === 0
          ? Math.min(0.48, Math.max(wind / 25, rain / 0.1, snow / 0.5) * 0.44)
          : risk;
      for (let i = 0; i < indices.length; i++)
        values[indices[i]] += weights[i] * v;
    }
    for (let i = 0; i < n; i++) {
      if (!sums[i]) continue;
      const intensity = Math.min(4, values[i] / sums[i]);
      const lower = Math.floor(intensity),
        frac = intensity - lower;
      const a = palette[lower],
        b = palette[Math.min(4, lower + 1)];
      for (let c = 0; c < 4; c++)
        img.data[i * 4 + c] =
          (a[c] + (b[c] - a[c]) * frac) * (c === 3 ? mask[i] : 1);
    }
    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL();
  }
  return { area, render };
}
