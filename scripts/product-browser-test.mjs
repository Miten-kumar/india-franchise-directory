import assert from "node:assert/strict";
import { chromium, devices } from "playwright";
const origin = process.env.FD_BROWSER_BASE_URL || "http://127.0.0.1:3219";
const hosted = process.env.FD_BROWSER_DATABASE_MODE === "hosted";
const development = process.env.FD_BROWSER_DEVELOPMENT === "1";
const browser = await chromium.launch({ headless: true });
async function chooseDropdown(page, control, option) {
  await control.press("ArrowDown");
  await page.getByRole("option", { name: option, exact: true }).click();
}
const fieldValue = (scope, name) =>
  scope.locator('input[type="hidden"][name="' + name + '"]').inputValue();

try {
  const desktop = await browser.newContext();
  const page = await desktop.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const home = await page.goto(origin);
  assert.equal(home.status(), 200);
  assert.equal(home.headers()["x-content-type-options"], "nosniff");
  await page.getByRole("heading", { name: "Catalogue coverage" }).waitFor();
  await page.getByText("Published brands", { exact: true }).waitFor();
  const input = page.getByRole("combobox", { name: /search/i }).first();
  await input.fill("Lenskart");
  await page
    .getByRole("option", { name: /Lenskart/i })
    .first()
    .waitFor();
  await input.press("Enter");
  await page.waitForURL("**/directory?**");
  await page
    .getByRole("link", { name: /Lenskart/i })
    .first()
    .waitFor();
  await page.goto(origin);
  const locationBrowser = page
    .getByRole("heading", { name: "Explore by state and city" })
    .locator("..");
  // The compact view lists the widest-covered states; the rest are one click
  // away behind "View all locations".
  const viewAllLocations = locationBrowser.getByRole("button", {
    name: /View all locations/,
  });
  if (await viewAllLocations.count()) await viewAllLocations.click();
  const groups = locationBrowser.locator(".location-group");
  const karnataka = groups.filter({ hasText: "Karnataka" });
  const maharashtra = groups.filter({ hasText: "Maharashtra" });
  const closedHeight = (await maharashtra.boundingBox()).height;
  await karnataka.click();
  await locationBrowser
    .getByRole("link", { name: "Bengaluru", exact: true })
    .waitFor();
  assert.equal(
    await locationBrowser
      .locator('.location-group[aria-expanded="true"]')
      .count(),
    1,
  );
  assert.equal((await maharashtra.boundingBox()).height, closedHeight);
  await maharashtra.click();
  assert.equal(await karnataka.getAttribute("aria-expanded"), "false");
  await locationBrowser
    .getByRole("button", { name: "Cities", exact: true })
    .click();
  await locationBrowser
    .getByRole("searchbox", { name: "Search states or cities" })
    .fill("Bengaluru");
  await locationBrowser
    .getByRole("link", { name: /Bengaluru Karnataka/ })
    .click();
  await page.waitForURL("**/locations/karnataka/bengaluru");
  await page
    .getByRole("heading", { name: "Franchises in Bengaluru" })
    .waitFor();
  assert.equal(await fieldValue(page, "state"), "Karnataka");
  assert.equal(await fieldValue(page, "city"), "Bengaluru");

  await page.goto(origin);
  const finder = page.getByRole("form", { name: "Find a franchise" });
  // The hero console carries search, city and budget. State and the rest of
  // the filters stay on the directory panel, so the first search is short.
  assert.equal(
    await finder
      .getByRole("combobox", { name: "State or union territory", exact: true })
      .count(),
    0,
  );
  const citySelect = finder.getByRole("combobox", {
    name: "City",
    exact: true,
  });
  const budgetSelect = finder.getByRole("combobox", {
    name: "Starting budget",
    exact: true,
  });
  await citySelect.press("ArrowDown");
  await citySelect.fill("Pune");
  await citySelect.press("Tab");
  assert.equal(await fieldValue(finder, "city"), "Pune");
  await citySelect.fill("Mumbai");
  await citySelect.fill("");
  await citySelect.press("Tab");
  assert.equal(await fieldValue(finder, "city"), "");
  await citySelect.fill("Pune");
  await citySelect.press("Tab");
  await finder.getByRole("button", { name: "Clear city" }).click();
  assert.equal(await fieldValue(finder, "city"), "");
  await finder.getByRole("combobox", { name: /search/i }).click();
  assert.equal(
    await finder.getByRole("combobox", { name: /search/i }).evaluate(
      (input) => getComputedStyle(input).outlineStyle,
    ),
    "none",
  );
  await citySelect.press("ArrowDown");
  await citySelect.fill("Benga");
  await page.getByRole("option", { name: "Bengaluru", exact: true }).click();
  await chooseDropdown(page, budgetSelect, "Up to ₹25 lakh");
  await budgetSelect.press("ArrowDown");
  await page.getByRole("listbox").waitFor();
  assert.equal(
    await page
      .locator(".discovery-select-menu")
      .evaluate((element) => getComputedStyle(element).animationName),
    "discovery-menu-enter",
  );
  await budgetSelect.press("Escape");
  assert.equal(await budgetSelect.getAttribute("aria-expanded"), "false");
  assert.equal(await fieldValue(finder, "budget"), "2500000");
  await page.evaluate(() => {
    window.discoveryNavigationTest = true;
  });
  await finder.getByRole("button", { name: "Search franchises" }).click();
  await page.waitForURL(
    (url) =>
      url.pathname === "/directory" &&
      url.searchParams.get("city") === "Bengaluru",
  );
  assert.equal(await page.evaluate(() => window.discoveryNavigationTest), true);
  assert.equal(new URL(page.url()).searchParams.get("budget"), "2500000");
  await page
    .getByRole("link", { name: "View Chai Sutta Bar profile" })
    .waitFor();
  assert.equal(
    await page.getByRole("link", { name: "View Lenskart profile" }).count(),
    0,
  );
  await chooseDropdown(
    page,
    page.getByRole("combobox", { name: "Group results", exact: true }),
    "Category",
  );
  await page.getByRole("button", { name: "Apply filters" }).click();
  await page.getByText("Grouped by category on this page").waitFor();
  assert.equal(new URL(page.url()).searchParams.get("city"), "Bengaluru");
  const activeFilters = page.getByRole("list", { name: "Active filters" });
  await activeFilters
    .getByRole("link", { name: "Remove filter Up to ₹25 lakh" })
    .click();
  await page.waitForURL(
    (url) =>
      !url.searchParams.has("budget") &&
      url.searchParams.get("city") === "Bengaluru",
  );
  const panel = page.getByRole("form", { name: "Franchise filters" });
  await panel.getByRole("button", { name: "Clear city" }).click();
  await panel.getByRole("button", { name: "Apply filters" }).click();
  await page.waitForURL((url) => !url.searchParams.has("city"));
  assert.equal(await fieldValue(panel, "city"), "");
  await page.goBack();
  await page.waitForURL((url) => url.searchParams.get("city") === "Bengaluru");
  const panelState = panel.getByRole("combobox", {
    name: "State or union territory",
    exact: true,
  });
  await panelState.press("ArrowDown");
  await panelState.fill("Karn");
  await page.getByRole("option", { name: "Karnataka", exact: true }).waitFor();
  await panelState.press("Enter");
  assert.equal(await fieldValue(panel, "state"), "Karnataka");
  // Choosing a state clears a city that belonged to the previous one.
  assert.equal(await fieldValue(panel, "city"), "");
  await page.goto(origin + "/investment/1-to-5-lakh");
  await page
    .getByRole("link", { name: "View Dr Lal PathLabs profile" })
    .waitFor();
  assert.equal(
    await page.getByRole("link", { name: "View Lenskart profile" }).count(),
    0,
  );

  await page.goto(origin + "/directory?q=Lenscart");
  await page
    .getByRole("link", { name: /Lenskart/i })
    .first()
    .waitFor();
  const profile = await page.goto(origin + "/brands/lenskart");
  assert.equal(profile.status(), 200);
  assert.equal(
    await page.locator('script[type="application/ld+json"]').count(),
    1,
  );
  await page.getByRole("button", { name: "Add to compare" }).click();
  await page.goto(origin + "/brands/amul");
  await page.getByRole("button", { name: "Add to compare" }).click();
  await page.goto(origin + "/compare");
  await page.getByRole("columnheader", { name: /Lenskart/i }).waitFor();
  await page.getByRole("columnheader", { name: /Amul/i }).waitFor();
  await page
    .getByText("Documented outlet addresses", { exact: true })
    .waitFor();
  await page.goto(origin + "/calculators");
  await page.getByLabel("Franchise fee (₹)", { exact: true }).fill("100000");
  await page.getByLabel("Monthly revenue (₹)").fill("40000");
  await page.getByLabel("Rent (₹)", { exact: true }).fill("16000");
  await page.getByLabel("Royalty percentage (%)").fill("10");
  await page.getByText("5.0 months", { exact: true }).waitFor();
  await page.goto(origin + "/contact?topic=technical");
  assert.equal(await page.getByLabel("Topic").inputValue(), "technical");
  await page.getByRole("link", { name: "mitup7869@gmail.com" }).waitFor();
  await page.goto(origin + "/booking?interest=sell");
  assert.equal(await page.getByLabel("I’m interested in").inputValue(), "sell");
  if (!hosted) {
    await page
      .getByText("Online submissions are temporarily unavailable.", {
        exact: true,
      })
      .waitFor();
  }
  await page.goto(origin + "/admin/inbox");
  await page.waitForURL("**/admin/login");
  await page.goto(origin + "/owner");
  await page.waitForURL("**/owner/login");
  const api = await desktop.request.get(origin + "/api/v1/brands/lenskart");
  assert.equal(api.status(), 200);
  assert.equal((await api.json()).name, "Lenskart");
  assert.equal(
    (
      await desktop.request.get(origin + "/api/v1/brands/nonexistent-profile")
    ).status(),
    404,
  );
  assert.equal(
    (await desktop.request.get(origin + "/api/health")).status(),
    hosted ? 200 : 503,
  );
  const sitemap = await desktop.request.get(origin + "/sitemap.xml");
  assert.ok((await sitemap.text()).includes("/brands/lenskart"));
  const manifest = await desktop.request.get(origin + "/manifest.webmanifest");
  assert.equal((await manifest.json()).display, "standalone");
  assert.equal(
    (await desktop.request.get(origin + "/app-icon-192.png")).status(),
    200,
  );
  const mobile = await browser.newContext({ ...devices["iPhone 13"] });
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(origin);
  await mobilePage
    .getByRole("heading", { name: "Catalogue coverage" })
    .waitFor();
  assert.ok(
    await mobilePage.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const menu = await mobilePage
    .getByRole("button", { name: "Toggle navigation" })
    .boundingBox();
  assert.ok(menu.x + menu.width <= 390);
  await mobilePage.emulateMedia({ reducedMotion: "reduce" });
  await mobilePage
    .getByRole("combobox", { name: "Starting budget" })
    .press("ArrowDown");
  const mobileMenu = mobilePage.locator(".discovery-select-menu");
  await mobileMenu.waitFor();
  const bounds = await mobileMenu.boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 391);
  const viewportHeight = await mobilePage.evaluate(() => innerHeight);
  assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= viewportHeight + 1);
  assert.equal(
    await mobileMenu.evaluate(
      (element) => getComputedStyle(element).animationName,
    ),
    "none",
  );
  await mobilePage.goto(origin + "/calculators");
  assert.ok(
    await mobilePage.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await mobilePage.goto(origin + "/booking");
  assert.ok(
    await mobilePage.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  if (!development) {
    await page.goto(origin);
    await page.evaluate(async () => await navigator.serviceWorker.ready);
    await page.waitForFunction(() =>
      Boolean(navigator.serviceWorker.controller),
    );
    await desktop.setOffline(true);
    await page.goto(origin + "/about");
    await page.getByRole("heading", { name: "You’re offline" }).waitFor();
    await assert.rejects(page.goto(origin + "/admin/inbox"));
  }
  assert.deepEqual(errors, []);
  console.log(
    "Desktop and 390 px mobile browser checks passed for linked filters, location groups and navigation.",
  );
} finally {
  await browser.close();
}
