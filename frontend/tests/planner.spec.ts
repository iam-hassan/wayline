import type { Trip } from "../src/trip";
import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".option")).toHaveCount(3);
});

test("forecast time changes the overlay but keeps ETA risk and ranking", async ({
  page,
}) => {
  const card = page.locator(".active").first();
  await expect(card).toContainText("Via US-30");
  const layer = page.locator(".weather-layer");
  await expect(layer).toHaveAttribute("data-hour", "0");
  const image = () =>
    layer
      .locator("canvas")
      .evaluateAll((frames) =>
        (
          frames.find((el) => el.style.opacity === "1") as HTMLCanvasElement
        ).toDataURL(),
      );
  const before = await image();
  await page.getByRole("button", { name: "+48h" }).click();
  await expect(page.getByRole("slider")).toHaveValue("48");
  await expect(layer).toHaveAttribute("data-hour", "48");
  expect(await image()).not.toBe(before);
  await expect(card).toContainText("Moderate risk");
  await page.getByRole("button", { name: "Play forecast" }).click();
  await expect(page.getByRole("slider")).toHaveValue("1");
  await page.getByRole("button", { name: "Pause forecast" }).click();
  await expect(page.locator(".vehicle")).toHaveCSS("opacity", "1");
  await expect(page.locator(".phase")).toHaveText("In transit");
  await page.getByRole("switch").click();
  await expect(layer).toHaveCount(0);
});

test("route cards, map callouts and checkpoints stay synchronized", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Select Via I-70" }).click();
  await expect(page.locator(".option.active")).toContainText("I-70");
  await page.getByRole("button", { name: "View details for Via I-70" }).click();
  await page.getByRole("button", { name: /Mile 125 / }).click();
  await expect(page.locator(".checkpoint")).toContainText("Mile 125");
  await page.getByRole("button", { name: "Close checkpoint" }).click();
  await page.getByRole("button", { name: "Route options" }).click();
  await page.getByLabel("Checkpoint interval").selectOption("50");
  await expect(
    page.getByText("50 mi intervals", { exact: false }).first(),
  ).toBeAttached();
  await expect(page.locator(".loading")).toHaveCount(0);
  await page
    .getByRole("button", { name: "View details for Via US-30" })
    .click();
  await expect(page.locator(".stop")).toHaveCount(8);
});

test("keyboard users can inspect the highest risk on an alternate route", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: /Inspect High risk .* for Via I-70/ })
    .press("Enter");
  await expect(page.locator(".option.active")).toContainText("I-70");
  await expect(page.locator(".checkpoint")).toContainText("High risk");
});

test("sample snowfall appears in the checkpoint list and map at the same ETA", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "View details for Via US-30" })
    .click();
  const stop = page.getByRole("button", { name: /Mile 50 / });
  await expect(stop).toContainText("0.86 in/h");
  await stop.click();
  const popup = page.locator(".checkpoint");
  await expect(popup).toContainText("Moderate risk");
  await expect(
    popup.getByRole("img", { name: "Snow" }).locator(".."),
  ).toHaveText("0.86 in/h");
  await page.getByRole("button", { name: "+6h", exact: true }).click();
  await expect(popup).toContainText("0.86 in/h");
});

test("saved trips persist and can be removed", async ({ page }) => {
  await page.getByRole("button", { name: "Save trip", exact: true }).click();
  await page.reload();
  await page.getByRole("button", { name: "Saved trips" }).click();
  await expect(page.getByRole("dialog")).toContainText("Columbus, OH");
  await page.getByRole("button", { name: "Remove trip" }).click();
  await expect(page.getByRole("dialog")).toContainText("No saved trips yet");
});

test("short city prefixes work on both fields before the server responds", async ({
  page,
}) => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/cities?*", async (route) => {
    await waiting;
    await route.fulfill({ json: { cities: [] } }).catch(() => {});
  });
  await page.getByRole("button", { name: "Edit trip" }).click();
  const origin = page.getByRole("combobox", { name: "Origin" });
  const destination = page.getByRole("combobox", { name: "Destination" });
  const first = page.getByRole("listbox").getByRole("option").first();
  const pending = page.waitForRequest("**/api/cities?q=da");
  await origin.fill("Da");
  await pending;
  await expect(first).toHaveText("Dallas, TX");
  await origin.press("l");
  await expect(first).toHaveText("Dallas, TX");
  await origin.press("Backspace");
  await expect(first).toHaveText("Dallas, TX");
  await origin.press("ArrowDown");
  await expect(
    page.getByRole("listbox").getByRole("option", { selected: true }),
  ).toHaveText("Dayton, OH");
  await origin.press("ArrowUp");
  await origin.press("Enter");
  await expect(origin).toHaveValue("Dallas, TX");
  await destination.fill("Ho");
  await expect(first).toHaveText("Houston, TX");
  await first.click();
  release();
  await expect(destination).toHaveValue("Houston, TX");
  await page.getByRole("button", { name: "Swap cities" }).click();
  await expect(destination).toHaveValue("Dallas, TX");
  await expect(origin).toHaveValue("Houston, TX");
});

test("a late search cannot replace a newer city's results", async ({
  page,
}) => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/cities?q=da", async (route) => {
    await waiting;
    await route.fulfill({ json: { cities: [] } }).catch(() => {});
  });
  await page.getByRole("button", { name: "New trip" }).click();
  const origin = page.getByRole("combobox", { name: "Origin" });
  const pending = page.waitForRequest("**/api/cities?q=da");
  await origin.fill("Da");
  await pending;
  await origin.fill("Da, TX");
  await expect(page.getByRole("option", { name: "Dalhart, TX" })).toBeVisible();
  release();
  await expect(
    page.getByRole("listbox").getByRole("option").first(),
  ).toHaveText("Dallas, TX");
  await origin.press("Escape");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await origin.press("ArrowDown");
  await page.getByRole("option", { name: "Dalhart, TX" }).click();
  await expect(origin).toHaveValue("Dalhart, TX");
});

test("new trip validates city selection and recovers from service errors", async ({
  page,
}) => {
  await page.route("**/api/cities?*", (route) =>
    route.fulfill({
      json: {
        cities: [
          {
            name: "Austin, TX",
            lat: 30.27,
            lon: -97.74,
            zone: "America/Chicago",
          },
        ],
      },
    }),
  );
  await page.route("**/api/trips", (route) =>
    route.fulfill({
      status: 503,
      json: { error: "Weather temporarily unavailable" },
    }),
  );
  await page.getByRole("button", { name: "New trip" }).click();
  await page.getByLabel("Origin", { exact: true }).fill("Austin");
  await page.getByRole("option", { name: "Austin, TX" }).click();
  await page.getByLabel("Destination", { exact: true }).fill("Test");
  await page.getByLabel("Load weight").fill("42000");
  await page.getByRole("button", { name: "Compare routes" }).click();
  await expect(page.getByRole("alert")).toContainText("suggestions");
  await page.getByLabel("Destination", { exact: true }).fill("Austin");
  await page.getByRole("option", { name: "Austin, TX" }).click();
  await page.getByRole("button", { name: "Compare routes" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Weather temporarily unavailable",
  );
  await page.keyboard.press("Escape");
  await expect(page.locator(".option")).toHaveCount(3);
});

test("phone layout fits the viewport and the map can expand", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const warnings: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("same key")) warnings.push(message.text());
  });
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(375);
  await page.getByRole("button", { name: "Expand map" }).click();
  await expect(page.locator("aside")).toBeHidden();
  await expect(page.getByLabel("Selected route")).toContainText("ETA");
  await page.getByRole("button", { name: "Select Via I-70" }).click();
  await expect(page.getByLabel("Selected route")).toContainText("I-70");
  await expect(page.locator(".vehicle")).toHaveCount(1);
  await page.getByRole("button", { name: "Exit full map" }).click();
  await expect(page.locator("aside")).toBeVisible();
  await expect(page.locator(".option.active")).toContainText("I-70");
  expect(warnings).toEqual([]);
});

test("core interface has no serious accessibility violations", async ({
  page,
}) => {
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const issues = report.violations
    .filter((v) => ["critical", "serious"].includes(v.impact || ""))
    .map((v) => [v.id, v.nodes.map((n) => n.target)]);
  expect(issues).toEqual([]);
});

test("changing corridors after inspecting a checkpoint draws fresh roads", async ({
  page,
}) => {
  const response = await page.request.post("/api/trips", {
    data: { demo: true, interval: 25, load: 32000 },
  });
  const moved: Trip = await response.json();
  // Relocate the complete fixture to exercise a long-distance map reset offline.
  moved.origin.lat -= 9;
  moved.destination.lat -= 9;
  moved.origin.name = "New origin";
  for (const route of moved.routes) {
    route.geometry = route.geometry.map(([a, b]) => [a - 9, b]);
    for (const point of route.points) point.lat -= 9;
  }
  await page
    .getByRole("button", { name: "View details for Via US-30" })
    .click();
  await page.locator(".stop").nth(5).click();
  await expect(page.locator(".checkpoint")).toBeVisible();
  await page.route("**/api/trips", (r) => r.fulfill({ json: moved }));
  await page.getByRole("button", { name: "New trip" }).click();
  await page.getByRole("button", { name: /Explore sample/ }).click();
  await expect(page.locator(".origin")).toContainText("New origin");
  await expect(page.locator(".checkpoint")).toHaveCount(0);
  const roads = page.locator(".leaflet-overlay-pane svg:not(.weather-layer)");
  await expect(roads.locator("path[stroke='#215ff5']").first()).toBeVisible();
  expect((await roads.boundingBox())!.width).toBeGreaterThan(500);
});
