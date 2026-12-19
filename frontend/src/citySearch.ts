import { useEffect, useState } from "react";
import type { City } from "./trip";

const cache = new Map<string, City[]>();
const normalize = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/^st\.?\s+/, "saint ")
    .replace(/^ft\.?\s+/, "fort ")
    .replace(/[^a-z0-9]/g, "");

// Share a small, lazy-loaded preview across the two fields. The full
// directory stays on the server and can refine the list without blocking input.
async function loadPopular() {
  const {
    default: { cities, aliases },
  } = await import("../data/popular.json");
  const rows = cities.map(([name, state, lat, lon, zone]) => ({
    key: normalize(String(name)),
    state: String(state).toLowerCase(),
    city: {
      name: name + ", " + state,
      lat: Number(lat),
      lon: Number(lon),
      zone: String(zone),
    },
  }));
  return { rows, aliases: aliases as Record<string, string> };
}
type Directory = Awaited<ReturnType<typeof loadPopular>>;
let loading: Promise<Directory> | undefined;

function preview({ rows, aliases }: Directory, query: string) {
  const [raw, state = ""] = query.split(",").map((part) => part.trim());
  const key = normalize(raw);
  if (!key) return [];
  const exact: City[] = [],
    prefixes: City[] = [];
  for (const row of rows) {
    if (!row.state.startsWith(state)) continue;
    if (row.key === key || row.city.name === aliases[key]) exact.push(row.city);
    else if (row.key.startsWith(key)) prefixes.push(row.city);
  }
  return [...exact, ...prefixes].slice(0, 7);
}

export function useCitySearch(text: string) {
  const query = text.trim().toLowerCase().replace(/\s+/g, " ");
  const [directory, setDirectory] = useState<Directory>();
  const [response, setResponse] = useState<{ query: string; error: boolean }>();
  useEffect(() => {
    loading ??= loadPopular();
    loading.then(setDirectory).catch(() => {
      loading = undefined;
    });
  }, []);
  useEffect(() => {
    if (!query || cache.has(query)) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          "/api/cities?q=" + encodeURIComponent(query),
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error();
        const { cities } = await response.json();
        if (controller.signal.aborted) return;
        if (cache.size >= 80) cache.delete(cache.keys().next().value!);
        cache.set(query, cities);
        setResponse({ query, error: false });
      } catch {
        if (!controller.signal.aborted) setResponse({ query, error: true });
      }
    }, 150);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query]);

  const saved = cache.get(query);
  const results =
    saved ?? (directory && query ? preview(directory, query) : []);
  const failed = response?.query === query && response.error;
  const message =
    !query || results.length
      ? ""
      : failed
        ? "City search is unavailable. Try again."
        : saved
          ? "No US cities found. Check the spelling or add a state."
          : "Searching…";
  return { results, message };
}
