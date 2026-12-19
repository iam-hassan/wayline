export type City = { name: string; lat: number; lon: number; zone: string };
export type Interval = 10 | 25 | 50;
export type Forecast = [wind: number, rain: number, snow: number, risk: number];
export type Checkpoint = {
  mile: number;
  elapsed: number;
  lat: number;
  lon: number;
  wind: number;
  rain: number;
  snow: number;
  risk: number;
  loadAdjusted: boolean;
  forecast: Forecast[];
};
export type Route = {
  id: number;
  name: string;
  geometry: [number, number][];
  elapsedSeconds: number[];
  seconds: number;
  miles: number;
  recommended: boolean;
  points: Checkpoint[];
  average: number;
  exposure: number[];
  peak: number;
};
export type RequestTrip = {
  demo: boolean;
  load: number;
  interval: Interval;
  origin?: City;
  destination?: City;
  departure?: string;
};
export type Trip = Required<Omit<RequestTrip, "departure">> & {
  departure: number;
  generated: number;
  routes: Route[];
};
export const sample: RequestTrip = { demo: true, load: 32000, interval: 25 };
export const levels = ["Low", "Moderate", "High", "Severe", "No Travel"];
export const risks = ["#13b77d", "#efb51d", "#fb812c", "#ed4246", "#92268a"];
export const colors = ["#215ff5", "#8056d8", "#546b90"];
export const reduceMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export const duration = (seconds: number) => {
  const min = Math.round(seconds / 60);
  return (min >= 60 ? Math.floor(min / 60) + "h " : "") + (min % 60) + "m";
};
export function date(
  seconds: number,
  timeZone: string,
  format: Intl.DateTimeFormatOptions,
) {
  return new Intl.DateTimeFormat("en-US", { timeZone, ...format }).format(
    seconds * 1000,
  );
}
// The arrival clock must agree across the route card, strip, popup and list.
export function checkpointZone(
  trip: Trip,
  route: Route,
  point: Checkpoint | null,
) {
  return point === route.points.at(-1)
    ? trip.destination.zone
    : trip.origin.zone;
}

export const clock = (seconds: number, zone: string, showZone = false) =>
  date(Math.round(seconds / 60) * 60, zone, {
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: showZone ? "short" : undefined,
  });
export const day = (seconds: number, zone: string) =>
  date(Math.round(seconds / 60) * 60, zone, { month: "short", day: "numeric" });
export function inputDate(seconds: number, timeZone: string) {
  const f = new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return f.format(seconds * 1000).replace(" ", "T");
}
export const initialDeparture = () =>
  Math.ceil((Date.now() / 1000 + 900) / 1800) * 1800;
export function asRequest(trip: Trip): RequestTrip {
  const { origin, destination, interval, load, demo, departure } = trip;
  return {
    origin,
    destination,
    interval,
    load,
    demo,
    departure: inputDate(departure, origin.zone),
  };
}

export async function getTrip(
  data: RequestTrip,
  signal: AbortSignal,
): Promise<Trip> {
  const response = await fetch("/api/trips", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal,
  });
  if (!response.headers.get("content-type")?.includes("json"))
    throw new Error(
      "The planner is temporarily unavailable. Try again in a moment.",
    );
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}
export function explanation(route: Route, routes: Route[]) {
  if (route.peak === 4)
    return "No Travel conditions are forecast on this route. Change the departure or destination.";
  const other = routes.find((r) => r.id !== route.id && r.peak < 4);
  if (!other)
    return routes.length > 1
      ? "The other routes have No Travel conditions."
      : "Only one distinct route was available.";
  const best = routes[0],
    compare = route.recommended ? other : route;
  const diff = Math.round((best.seconds - compare.seconds) / 60);
  for (const n of [3, 2]) {
    const miles = compare.exposure[n] - best.exposure[n];
    if (miles > 0)
      return (
        best.name +
        " has " +
        Number(miles.toFixed(1)) +
        " fewer " +
        levels[n].toLowerCase() +
        "-risk miles than " +
        compare.name +
        (diff > 0
          ? " for " + diff + " extra minutes."
          : " and is at least as fast.")
      );
  }
  if (best.average < compare.average)
    return (
      best.name +
      " has the lowest average risk after comparing severe and high-risk miles."
    );
  return best.name + " is fastest among routes with equal weather risk.";
}
