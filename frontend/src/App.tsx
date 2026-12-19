import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  LoaderCircle,
  Plus,
  Route as RouteIcon,
  Trash2,
} from "lucide-react";
import TripMap from "./map/TripMap";
import Routes from "./Routes";
import { TripForm } from "./TripForm";
import { Guide, Modal } from "./ui";
import {
  asRequest,
  getTrip,
  reduceMotion,
  initialDeparture,
  inputDate,
  sample,
  type Trip,
  type Route,
  type RequestTrip,
  type Checkpoint,
  type City,
} from "./trip";

type Panel = "new" | "edit" | "guide" | "saved";
const storage = "wayline.saved.v1";
function validCity(city?: City) {
  if (
    !city ||
    typeof city.name !== "string" ||
    !city.name.trim() ||
    typeof city.zone !== "string" ||
    !Number.isFinite(city.lat) ||
    !Number.isFinite(city.lon)
  )
    return false;
  try {
    inputDate(0, city.zone);
    return true;
  } catch {
    return false;
  }
}
function validSavedTrip(v: RequestTrip) {
  return (
    v &&
    typeof v.demo === "boolean" &&
    validCity(v.origin) &&
    validCity(v.destination) &&
    [10, 25, 50].includes(v.interval) &&
    Number.isInteger(v.load) &&
    v.load >= 0 &&
    v.load <= 200000 &&
    typeof v.departure === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v.departure)
  );
}
function savedTrips(): RequestTrip[] {
  try {
    const stored = JSON.parse(localStorage.getItem(storage) ?? "[]");
    return Array.isArray(stored) ? stored.filter(validSavedTrip) : [];
  } catch {
    return [];
  }
}
const keyOf = (v: RequestTrip) =>
  [
    v.origin?.name,
    v.destination?.name,
    v.load,
    v.interval,
    v.demo ? "sample" : v.departure,
  ].join("|");

export default function App() {
  const [trip, setTrip] = useState<Trip>();
  const [selected, setSelected] = useState<Route>();
  const [detail, open] = useState(false);
  const [point, inspect] = useState<Checkpoint | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [draft, setDraft] = useState<RequestTrip>();
  const [adjusted, setAdjusted] = useState(false);
  const [full, setFull] = useState(false);
  const [saved, setSaved] = useState(savedTrips);
  const [notice, notify] = useState("");
  const controller = useRef<AbortController | null>(null);
  const loadingInitial = useRef(false);
  const side = useRef<HTMLElement>(null);
  const select = useCallback((route: Route) => {
    setSelected(route);
    inspect(null);
  }, []);
  const load = useCallback(
    async (request: RequestTrip, initial = false, keepRoute?: string) => {
      controller.current?.abort();
      const c = new AbortController();
      controller.current = c;
      loadingInitial.current = initial;
      setBusy(true);
      setError("");
      const timer = setTimeout(() => c.abort("timeout"), 60000);
      try {
        const next = await getTrip(request, c.signal);
        if (c.signal.aborted) return;
        setTrip(next);
        select(
          next.routes.find((route) => route.name === keepRoute) ??
            next.routes[0],
        );
        open(false);
        if (!initial) setPanel(null);
        setFull(false);
        side.current?.scrollTo(0, 0);
      } catch (e) {
        if (c.signal.reason === "timeout")
          setError(
            "Planning took too long. Try a shorter route or a larger checkpoint interval.",
          );
        else if (!c.signal.aborted)
          setError(
            e instanceof Error && !(e instanceof TypeError)
              ? e.message
              : "Couldn’t reach the planner. Check your connection and try again.",
          );
      } finally {
        clearTimeout(timer);
        if (controller.current === c) {
          loadingInitial.current = false;
          setBusy(false);
        }
      }
    },
    [select],
  );
  useEffect(() => {
    load(sample, true);
    return () => controller.current?.abort();
  }, [load]);
  useEffect(() => {
    side.current?.scrollTo(0, 0);
    if (innerWidth <= 760 && detail)
      side.current?.scrollIntoView({
        behavior: reduceMotion() ? "auto" : "smooth",
      });
  }, [detail]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => notify(""), 3000);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !panel && !point) setFull(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [panel, point]);
  function close() {
    if (!loadingInitial.current) {
      controller.current?.abort();
      setBusy(false);
    }
    setError("");
    setPanel(null);
  }
  function showPanel(next: Panel) {
    // A late interval refresh must not dismiss a newly opened form.
    if (busy && !loadingInitial.current) close();
    setPanel(next);
  }
  function edit(request?: RequestTrip) {
    setError("");
    setAdjusted(false);
    if (
      request?.origin &&
      request.departure &&
      request.departure < inputDate(Date.now() / 1000, request.origin.zone)
    ) {
      request = {
        ...request,
        departure: inputDate(initialDeparture(), request.origin.zone),
      };
      setAdjusted(true);
    }
    setDraft(request);
    showPanel(request ? "edit" : "new");
  }
  function toggleSave(v: RequestTrip) {
    const rest = saved.filter((x) => keyOf(x) !== keyOf(v));
    const adding = rest.length === saved.length;
    const next = adding ? [v, ...saved] : rest;
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      setSaved(next);
      notify(adding ? "Trip saved on this device" : "Trip removed");
    } catch {
      notify(
        "Browser storage unavailable. Enable local storage to save trips.",
      );
    }
  }
  const current = trip && asRequest(trip);
  return (
    <>
      <header>
        <h1 className="brand">
          <img src="/wayline.svg" alt="" />
          Wayline
        </h1>
        <nav>
          <button
            className="nav-active"
            aria-current="page"
            onClick={() => {
              setFull(false);
              open(false);
              inspect(null);
              side.current?.scrollTo(0, 0);
            }}
          >
            <RouteIcon />
            Route planner
          </button>
          <button onClick={() => showPanel("saved")} aria-label="Saved trips">
            <Bookmark />
            <span>Saved trips</span>
          </button>
        </nav>
        <div className="actions row">
          <button
            className="guide-button"
            aria-label="Risk guide"
            onClick={() => showPanel("guide")}
          >
            <BookOpen />
            <span>Risk guide</span>
          </button>
          <button className="primary" onClick={() => edit()}>
            <Plus />
            New trip
          </button>
        </div>
      </header>
      {trip && selected && current ? (
        <main className={full ? "full" : ""}>
          <aside ref={side} hidden={full} aria-label="Trip and route options">
            <Routes
              trip={trip}
              selected={selected}
              select={select}
              point={point}
              details={detail}
              open={(value) => {
                open(value);
                inspect(null);
              }}
              edit={() => edit(current)}
              save={() => toggleSave(current)}
              saved={saved.some((x) => keyOf(x) === keyOf(current))}
              interval={(interval) => {
                if (
                  !current.demo &&
                  current.departure! <
                    inputDate(Date.now() / 1000 - 900, trip.origin.zone)
                )
                  edit({ ...current, interval });
                else load({ ...current, interval }, false, selected.name);
              }}
              inspect={(pt) => {
                inspect(pt);
                if (innerWidth <= 760)
                  window.scrollTo({
                    top: 0,
                    behavior: reduceMotion() ? "auto" : "smooth",
                  });
              }}
            />
          </aside>
          <TripMap
            key={[
              trip.origin.lat,
              trip.origin.lon,
              trip.destination.lat,
              trip.destination.lon,
            ].join(",")}
            trip={trip}
            selected={selected}
            select={select}
            point={point}
            inspect={inspect}
            full={full}
            paused={!!panel || busy}
            expand={() => setFull((v) => !v)}
          />
          {trip.demo && (
            <div
              className="demo-label"
              title="Actual truck routes with simulated weather"
            >
              Sample trip
            </div>
          )}
        </main>
      ) : (
        <div className="empty">
          {busy ? (
            <>
              <LoaderCircle className="spin" />
              Loading sample trip…
            </>
          ) : (
            <>
              <p role="alert">{error || "No trip loaded"}</p>
              <button className="primary" onClick={() => load(sample)}>
                Retry
              </button>
            </>
          )}
        </div>
      )}
      {busy && trip && !panel && (
        <div className="loading" role="status">
          <LoaderCircle className="spin" />
          Updating routes… <button onClick={close}>Cancel</button>
        </div>
      )}
      {((error && !panel && trip) || notice) && (
        <div className="toast" role="status">
          {notice || error}
          <button
            onClick={() => {
              notify("");
              setError("");
            }}
          >
            Dismiss
          </button>
        </div>
      )}
      {panel && (
        <Modal
          title={
            {
              new: "New trip",
              edit: "Edit trip",
              guide: "Risk guide",
              saved: "Saved trips",
            }[panel]
          }
          close={close}
        >
          {(panel === "edit" || panel === "new") && (
            <TripForm
              initial={draft}
              submit={(request) => {
                const sameTrip =
                  trip &&
                  request.demo === trip.demo &&
                  (request.demo ||
                    (request.origin?.name === trip.origin.name &&
                      request.destination?.name === trip.destination.name &&
                      request.departure === current?.departure));
                load(request, false, sameTrip ? selected?.name : undefined);
              }}
              busy={busy}
              error={error}
              clearError={() => setError("")}
              adjusted={adjusted}
            />
          )}
          {panel === "guide" && <Guide />}
          {panel === "saved" && (
            <div className="saved-list">
              {saved.length === 0 ? (
                <>
                  <Bookmark />
                  <h3>No saved trips yet</h3>
                  <p>
                    Use the bookmark next to Trip details to keep a trip on this
                    device.
                  </p>
                  <button className="primary" onClick={close}>
                    Back to planner
                  </button>
                </>
              ) : (
                <>
                  <p>
                    Saved on this device. Select a trip to review its departure
                    and check a new forecast.
                  </p>
                  {saved.map((v) => (
                    <div className="row between" key={keyOf(v)}>
                      <button onClick={() => (v.demo ? load(v) : edit(v))}>
                        <b>
                          {v.origin?.name} <ArrowRight /> {v.destination?.name}
                        </b>
                        <small>
                          {v.demo
                            ? "Sample trip"
                            : v.departure?.replace("T", " · ")}{" "}
                          · {v.load.toLocaleString("en-US")} lb · {v.interval}{" "}
                          mi
                        </small>
                      </button>
                      <button
                        className="icon"
                        aria-label="Remove trip"
                        onClick={() => toggleSave(v)}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  ))}
                  {error && <p role="alert">{error}</p>}
                </>
              )}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
