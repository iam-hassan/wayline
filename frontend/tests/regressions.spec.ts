import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".option")).toHaveCount(3);
});

test("editing the sample keeps I-90 and its weather across the weight cutoff", async ({
  page,
}) => {
  const route = page.locator(".option").filter({ hasText: "Via I-90" });
  await route.locator(".route-main").click();
  await expect(route).toContainText("High risk");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  for (const [load, severe] of [
    [42500, true],
    [40000, false],
    [40001, true],
    [32000, false],
  ] as const) {
    await button("Edit trip").click();
    const weight = page.getByLabel("Load weight");
    await weight.fill(String(load));
    const response = page.waitForResponse((r) =>
      r.url().endsWith("/api/trips"),
    );
    if (load === 42500)
      await button("Explore sample trip with simulated weather").click();
    else await weight.press("Enter");
    const data = await (await response).json();
    expect(data).toMatchObject({ demo: true, load, interval: 25 });
    await expect(route).toHaveClass(/active/);
    await expect(route).toContainText(severe ? "Severe risk" : "High risk");
    await button("View details for Via I-90").click();
    const point = page.getByRole("button", { name: /Mile 125 / });
    await expect(point).toContainText("38.5 mph");
    await expect(point).toContainText(severe ? "Severe risk" : "High risk");
    await expect(page.locator(".breakdown")).toContainText(
      severe ? "Severe · 75 mi" : "High · 125 mi",
    );
    await button("Route options").click();
  }
});

test("live weather on an unchanged sample requires an explicit switch", async ({
  page,
}) => {
  await page.route("**/api/trips", (route) =>
    route.fulfill({ status: 503, json: { error: "Offline" } }),
  );
  await page.getByRole("button", { name: "Edit trip" }).click();
  const req = page.waitForRequest("**/api/trips");
  await page
    .getByRole("button", { name: "Switch to live routes and weather" })
    .click();
  expect((await req).postDataJSON().demo).toBe(false);
  await expect(page.getByRole("alert")).toHaveText("Offline");
});

test("a full city label can be pasted, but spelling hints require selection", async ({
  page,
}) => {
  await page.route("**/api/cities?q=dalas", (route) =>
    route.fulfill({ json: { cities: [] } }),
  );
  await page.getByRole("button", { name: "New trip" }).click();
  const origin = page.getByRole("combobox", { name: "Origin" });
  const destination = page.getByRole("combobox", { name: "Destination" });
  await origin.fill("Dalas");
  await expect(page.getByText("Did you mean…")).toBeVisible();
  await expect(page.getByRole("option", { name: "Dallas, TX" })).toBeVisible();
  await origin.press("Tab");
  await expect(origin).toHaveValue("Dalas");
  await origin.fill("dallas,tx");
  await expect(page.getByRole("option", { name: "Dallas, TX" })).toBeVisible();
  await destination.fill("Ft");
  await expect(origin).toHaveValue("Dallas, TX");
  await destination.press("Enter");
  await expect(destination).toHaveValue("Fort Worth, TX");
});

test("custom departures survive swaps, clear correctly and show load errors locally", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Edit trip" }).click();
  const date = page.locator("input[type=datetime-local]");
  const tomorrow =
    new Date(Date.now() + 86400000).toISOString().slice(0, 10) + "T15:30";
  await date.fill(tomorrow);
  await page.getByLabel("Swap cities").click();
  await expect(date).toHaveValue(tomorrow);
  await date.fill("");
  await expect(date).toHaveValue("");
  await page.getByLabel("Load weight").fill("0.5");
  await page.getByRole("button", { name: /Explore sample/ }).click();
  await expect(page.getByRole("alert")).toContainText("whole load");
  await page.getByLabel("Load weight").fill("42500");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("corrupt saved entries do not hide valid trips or stop the planner", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Save trip", exact: true }).click();
  await page.evaluate(() => {
    const key = "wayline.saved.v1";
    const [trip] = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(
      key,
      JSON.stringify([
        null,
        {},
        { ...trip, origin: { ...trip.origin, zone: "Invalid/Zone" } },
        trip,
      ]),
    );
  });
  await page.reload();
  await expect(page.locator(".option")).toHaveCount(3);
  await page.getByLabel("Saved trips").click();
  await expect(page.getByLabel("Remove trip")).toHaveCount(1);
  await expect(page.getByRole("dialog")).toContainText("Chicago, IL");
});

test("opening a dialog pauses the forecast and a new interval starts at departure", async ({
  page,
}) => {
  await page.getByLabel("Play forecast").click();
  await expect(page.getByRole("slider")).toHaveValue("1");
  await page.getByLabel("Risk guide").click();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByLabel("Play forecast")).toBeVisible();
  await page.getByLabel("Play forecast").click();
  await page.getByLabel("Checkpoint interval").selectOption("10");
  await expect(page.getByText("10 mi intervals").first()).toBeAttached();
  await expect(page.locator(".loading")).toHaveCount(0);
  await expect(page.getByRole("slider")).toHaveValue("0");
  await expect(page.getByLabel("Play forecast")).toBeVisible();
});

test("phone endpoint and checkpoint popups clear the controls after resize", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const destination = page.getByRole("button", {
    name: /Destination conditions/,
  });
  const arrival = (
    await page.locator(".option.active .arrival").innerText()
  ).split("ETA ")[1];
  await destination.click();
  await expect(page.locator(".checkpoint")).toContainText("Destination");
  await expect(page.locator(".checkpoint")).toContainText(arrival);
  await page.getByLabel("Close checkpoint").click();
  await page.locator(".profile").nth(2).press("Enter");
  const visible = () =>
    page.evaluate(() => {
      const rect = (s: string) =>
        document.querySelector(s)?.getBoundingClientRect();
      const popup = rect(".leaflet-popup-content-wrapper");
      const map = rect(".map")!;
      const header = rect(".map-summary") ?? rect(".heat-toggle")!;
      return (
        !!popup &&
        popup.top >= header.bottom &&
        popup.bottom <= rect(".timeline")!.top &&
        popup.left >= map.left &&
        popup.right <= rect(".map-tools")!.left
      );
    });
  await expect.poll(visible).toBe(true);
  await page.getByLabel("Expand map").click();
  await expect.poll(visible).toBe(true);
  await page.getByLabel("Close checkpoint").click();
  await expect(page.locator(".checkpoint")).toHaveCount(0);
});
