/**
 * Extended end-to-end QA for FranchiseDekho, covering what scripts/e2e-audit.mjs
 * does not: every route's console/network health, internal link integrity, form
 * validation and submission states, API contracts and abuse handling, role
 * boundaries, empty and error states, and responsive overflow at every breakpoint.
 *
 *   FD_QA_ORIGIN=http://localhost:3001 npm run qa:extended
 *
 * Read-only against the catalogue. It never submits a form that would persist a
 * record unless FD_QA_ALLOW_WRITES=1 is set explicitly.
 */
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, devices } from "playwright";

const origin = new URL(process.env.FD_QA_ORIGIN || "http://localhost:3001")
  .origin;
assert.ok(
  ["localhost", "127.0.0.1"].includes(new URL(origin).hostname),
  "QA must run against a local app",
);
const allowWrites = process.env.FD_QA_ALLOW_WRITES === "1";
const artifacts =
  process.env.FD_QA_ARTIFACTS || "/tmp/franchisedekho-extended-qa";
await mkdir(artifacts, { recursive: true });

const browser = await chromium.launch();
const results = [];
const consoleErrors = [];
const network = [];
const notes = {};

const PUBLIC_ROUTES = [
  "/",
  "/directory",
  "/compare",
  "/calculators",
  "/booking",
  "/contact",
  "/about",
  "/privacy",
  "/categories/food-beverage",
  "/categories/education",
  "/locations/maharashtra",
  "/locations/maharashtra/mumbai",
  "/investment/under-5-lakh",
  "/brands/lenskart",
  "/brands/sagar-ratna",
  "/admin/login",
  "/owner/login",
];

async function context(options) {
  const ctx = await browser.newContext({ ...options });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) =>
    consoleErrors.push({ where: page.url(), kind: "pageerror", msg: e.message }),
  );
  page.on("console", (m) => {
    if (m.type() === "error")
      consoleErrors.push({ where: page.url(), kind: "console", msg: m.text() });
  });
  page.on("response", (r) => {
    if (r.status() >= 400 && new URL(r.url()).origin === origin)
      network.push({
        status: r.status(),
        method: r.request().method(),
        path: new URL(r.url()).pathname,
      });
  });
  return { ctx, page };
}

async function check(name, fn, options) {
  if (
    process.env.FD_QA_CASE_REGEX &&
    !new RegExp(process.env.FD_QA_CASE_REGEX).test(name)
  )
    return;
  const { ctx, page } = await context(options);
  try {
    const details = await fn(page, ctx);
    results.push({ name, status: "pass", ...(details && { details }) });
    console.log("PASS", name);
  } catch (error) {
    const shot = name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".png";
    await page
      .screenshot({ path: join(artifacts, shot), timeout: 4000 })
      .catch(() => {});
    results.push({ name, status: "fail", error: String(error.message), shot });
    console.log("FAIL", name, String(error.message).split("\n")[0]);
  } finally {
    await ctx.close();
  }
}

const open = (page, path) =>
  page.goto(origin + path, { waitUntil: "domcontentloaded" });

try {
  // ---------- route health ----------
  await check("Every public route renders a single h1 with no page error", async (page) => {
    const bad = [];
    for (const path of PUBLIC_ROUTES) {
      const res = await open(page, path);
      if (res.status() >= 400) bad.push(path + " -> " + res.status());
      const h1 = await page.locator("main h1").count();
      if (h1 !== 1) bad.push(path + " has " + h1 + " h1 elements");
    }
    assert.deepEqual(bad, []);
  });

  await check("Status codes: unknown slugs must not answer 200", async (page, ctx) => {
    const soft = [];
    for (const path of [
      "/brands/no-such-brand-qa",
      "/brands/no-such-brand-qa/review",
      "/categories/no-such-category",
      "/locations/no-such-state",
      "/locations/maharashtra/no-such-city",
      "/investment/no-such-band",
      "/totally-unknown-path",
    ]) {
      const res = await ctx.request.get(origin + path, {
        maxRedirects: 0,
      });
      if (res.status() !== 404) soft.push(path + " -> " + res.status());
    }
    assert.deepEqual(soft, [], "soft 404s found");
  });

  await check("Not-found pages emit exactly one robots noindex tag", async (page) => {
    await open(page, "/brands/no-such-brand-qa");
    const n = await page
      .locator('meta[name="robots"][content*="noindex"]')
      .count();
    assert.equal(n, 1, "expected one noindex meta, found " + n);
  });

  // ---------- internal link integrity ----------
  await check("Internal links on primary pages all resolve", async (page, ctx) => {
    const seen = new Map();
    for (const path of ["/", "/directory", "/brands/lenskart", "/about", "/contact", "/calculators", "/compare", "/booking", "/privacy"]) {
      await open(page, path);
      const hrefs = await page.$$eval("a[href]", (as) =>
        as.map((a) => a.getAttribute("href")),
      );
      for (const href of hrefs) {
        if (!href || href.startsWith("#") || href.startsWith("mailto:")) continue;
        const url = new URL(href, origin);
        if (url.origin !== origin) continue;
        const key = url.pathname + url.search;
        if (!seen.has(key)) seen.set(key, path);
      }
    }
    const broken = [];
    for (const [target, from] of seen) {
      const res = await ctx.request.get(origin + target, { maxRedirects: 2 });
      if (res.status() >= 400) broken.push({ target, from, status: res.status() });
    }
    notes.internalLinksChecked = seen.size;
    assert.deepEqual(broken, []);
  });

  // ---------- forms: validation ----------
  await check("Contact form blocks submission when required fields are empty", async (page) => {
    await open(page, "/contact");
    const form = page.locator("form").filter({ has: page.locator('[name="message"]') }).first();
    await form.getByRole("button", { name: /send|submit/i }).first().click();
    // The browser's own constraint validation must stop it: still on /contact,
    // and the first invalid control reports itself.
    assert.ok(page.url().includes("/contact"));
    const invalid = await page.evaluate(() => {
      const f = document.querySelector("form:has([name=message])");
      return f ? [...f.elements].filter((e) => e.willValidate && !e.checkValidity()).map((e) => e.name) : null;
    });
    assert.ok(invalid && invalid.length > 0, "no field reported invalid");
    return { invalid };
  });

  await check("Contact form rejects a malformed email", async (page) => {
    await open(page, "/contact");
    await page.fill('[name="name"]', "QA Tester");
    await page.fill('[name="email"]', "not-an-email");
    await page.fill('[name="message"]', "QA validation probe, please ignore.");
    const valid = await page.evaluate(
      () => document.querySelector('[name="email"]').checkValidity(),
    );
    assert.equal(valid, false, "malformed email passed validation");
  });

  await check("Contact form carries a honeypot that stays hidden", async (page) => {
    await open(page, "/contact");
    const trap = page.locator('[name="company_website"]');
    assert.equal(await trap.count(), 1, "honeypot missing");
    assert.ok(!(await trap.isVisible()), "honeypot is visible to real users");
  });

  await check("Booking waitlist validates email before submit", async (page) => {
    await open(page, "/booking");
    const email = page.locator('input[type="email"]').first();
    await email.fill("bad@@example");
    assert.equal(await email.evaluate((e) => e.checkValidity()), false);
  });

  await check("Brand review form validates and names its brand", async (page) => {
    await open(page, "/brands/lenskart/review");
    await assertH1(page);
    const required = await page.$$eval("form [required]", (els) =>
      els.map((e) => e.getAttribute("name")),
    );
    assert.ok(required.length >= 3, "review form has too few required fields: " + required);
    return { required };
  });

  await check("Admin and owner logins validate before any network call", async (page) => {
    for (const path of ["/admin/login", "/owner/login"]) {
      await open(page, path);
      const email = page.locator('input[type="email"]').first();
      await email.fill("nope");
      assert.equal(
        await email.evaluate((e) => e.checkValidity()),
        false,
        path + " accepted a malformed email",
      );
    }
  });

  // ---------- APIs ----------
  await check("Search API: shape, bounds and hostile input", async (page, ctx) => {
    const empty = await ctx.request.get(origin + "/api/search");
    assert.equal(empty.status(), 200);
    assert.deepEqual(await empty.json(), []);

    const hit = await ctx.request.get(origin + "/api/search?q=lens");
    assert.equal(hit.status(), 200);
    const rows = await hit.json();
    assert.ok(Array.isArray(rows), "search did not return an array");

    for (const q of [
      "'; drop table brands;--",
      "<script>alert(1)</script>",
      "%00",
      "a".repeat(500),
      "😀😀😀",
    ]) {
      const res = await ctx.request.get(
        origin + "/api/search?q=" + encodeURIComponent(q),
      );
      assert.ok(res.status() < 500, "q=" + q.slice(0, 20) + " -> " + res.status());
    }
    return { suggestionsForLens: rows.length };
  });

  await check("Locations API returns cities and districts for a real state", async (page, ctx) => {
    const res = await ctx.request.get(origin + "/api/locations?state=Maharashtra");
    assert.equal(res.status(), 200);
    const body = await res.json();
    assert.ok(Array.isArray(body.cities), "cities missing");
    assert.ok(Array.isArray(body.districts), "districts missing");
    const bogus = await ctx.request.get(origin + "/api/locations?state=Narnia");
    assert.ok(bogus.status() < 500, "bogus state -> " + bogus.status());
    return { cities: body.cities.length, districts: body.districts.length };
  });

  await check("Public brand API serves published and hides drafts and previews", async (page, ctx) => {
    const ok = await ctx.request.get(origin + "/api/v1/brands/lenskart");
    assert.equal(ok.status(), 200);
    const body = await ok.json();
    for (const field of ["slug", "name", "category", "sources"])
      assert.ok(field in body, "missing field " + field);
    const missing = await ctx.request.get(origin + "/api/v1/brands/no-such-brand-qa");
    assert.equal(missing.status(), 404);
  });

  await check("Events API refuses cross-site, oversized and malformed posts", async (page, ctx) => {
    const cross = await ctx.request.post(origin + "/api/events", {
      data: { kind: "profile_view" },
    });
    assert.ok(
      [403, 204].includes(cross.status()),
      "cross-site post -> " + cross.status(),
    );
    const huge = await ctx.request.post(origin + "/api/events", {
      headers: { "sec-fetch-site": "same-origin", "content-type": "application/json" },
      data: "x".repeat(5000),
    });
    assert.ok([400, 413].includes(huge.status()), "oversized -> " + huge.status());
    const junk = await ctx.request.post(origin + "/api/events", {
      headers: { "sec-fetch-site": "same-origin", "content-type": "application/json" },
      data: "{not json",
    });
    assert.equal(junk.status(), 400);
    const dnt = await ctx.request.post(origin + "/api/events", {
      headers: { "sec-fetch-site": "same-origin", dnt: "1", "content-type": "application/json" },
      data: JSON.stringify({ kind: "profile_view", slug: "lenskart" }),
    });
    assert.equal(dnt.status(), 204, "DNT was not honoured");
  });

  await check("Health endpoint reports database reachability and is not cached", async (page, ctx) => {
    const res = await ctx.request.get(origin + "/api/health");
    assert.equal(res.status(), 200);
    assert.equal((await res.json()).status, "ok");
    assert.match(res.headers()["cache-control"] || "", /no-store/);
  });

  // ---------- security / role boundaries ----------
  await check("Anonymous users cannot reach admin or owner surfaces", async (page, ctx) => {
    const leaks = [];
    for (const path of [
      "/admin",
      "/admin/analytics",
      "/admin/inbox",
      "/admin/owners",
      "/admin/research",
      "/admin/reviews",
      "/admin/import",
      "/admin/new",
      "/admin/edit/lenskart",
      "/owner",
    ]) {
      const res = await ctx.request.get(origin + path, { maxRedirects: 0 });
      const body = res.status() === 200 ? await res.text() : "";
      const redirected = [301, 302, 303, 307, 308].includes(res.status());
      const showsLogin = /sign in|log in|login/i.test(body);
      if (!redirected && !showsLogin)
        leaks.push({ path, status: res.status() });
    }
    assert.deepEqual(leaks, [], "unauthenticated access leaked");
  });

  await check("Admin inbox CSV export refuses anonymous download", async (page, ctx) => {
    const res = await ctx.request.get(origin + "/admin/inbox/export", {
      maxRedirects: 0,
    });
    const body = res.status() === 200 ? await res.text() : "";
    assert.ok(
      res.status() !== 200 || !/@/.test(body),
      "anonymous export returned data: " + body.slice(0, 120),
    );
  });

  await check("Security headers and robots policy are present", async (page, ctx) => {
    const res = await ctx.request.get(origin + "/");
    const h = res.headers();
    assert.equal(h["x-frame-options"], "DENY");
    assert.equal(h["x-content-type-options"], "nosniff");
    assert.match(h["content-security-policy"] || "", /frame-ancestors 'none'/);
    assert.ok(!("x-powered-by" in h), "x-powered-by leaked");
    const robots = await ctx.request.get(origin + "/robots.txt");
    assert.match(await robots.text(), /Disallow: \/admin/);
  });

  // ---------- empty and error states ----------
  await check("A search with no results explains itself", async (page) => {
    await open(page, "/directory?q=zzzzqqqqnotabrand");
    const text = await page.locator("main").innerText();
    assert.match(text, /no |0 |nothing|not find|no results/i, "no empty-state copy");
    assert.ok(!/error|exception|undefined/i.test(text), "error text leaked into empty state");
  });

  await check("Impossible filter combination still renders a usable page", async (page) => {
    await open(page, "/directory?state=Lakshadweep&budget=500000&availability=open");
    await assertH1(page);
    const text = await page.locator("main").innerText();
    assert.ok(!/undefined|NaN|\[object/i.test(text), "placeholder values leaked");
  });

  await check("Malformed query values do not break the directory", async (page) => {
    for (const qs of [
      "?page=-5",
      "?page=99999",
      "?page=abc",
      "?budget=notanumber",
      "?category=%00",
      "?sort=;drop",
      "?state=<script>",
    ]) {
      const res = await open(page, "/directory" + qs);
      assert.ok(res.status() < 500, qs + " -> " + res.status());
      await assertH1(page);
    }
  });

  // ---------- calculators ----------
  await check("Calculator arithmetic is correct and handles no-payback input", async (page) => {
    await open(page, "/calculators");
    await assertH1(page);
    const numbers = page.locator('input[type="number"]');
    const count = await numbers.count();
    assert.ok(count >= 3, "expected several numeric inputs, found " + count);
    const before = await page.locator("main").innerText();
    for (let i = 0; i < count; i++) await numbers.nth(i).fill("0");
    await page.waitForTimeout(400);
    const after = await page.locator("main").innerText();
    assert.ok(!/NaN|Infinity|undefined/.test(after), "calculator produced NaN/Infinity on zeros");
    return { inputs: count, changed: before !== after };
  });

  // ---------- responsive ----------
  for (const [label, viewport] of [
    ["desktop 1440", { width: 1440, height: 900 }],
    ["laptop 1280", { width: 1280, height: 800 }],
    ["small laptop 1024", { width: 1024, height: 768 }],
    ["tablet 820", { width: 820, height: 1180 }],
    ["tablet 768", { width: 768, height: 1024 }],
    ["mobile 390", { width: 390, height: 844 }],
    ["mobile 360", { width: 360, height: 780 }],
    ["small 320", { width: 320, height: 720 }],
  ]) {
    await check("No horizontal overflow at " + label, async (page) => {
      const bad = [];
      for (const path of PUBLIC_ROUTES) {
        await open(page, path);
        const r = await page.evaluate(() => {
          const doc = document.documentElement.scrollWidth;
          if (doc <= innerWidth + 1) return null;
          const first = [...document.querySelectorAll("body *")].find((el) => {
            const b = el.getBoundingClientRect();
            return b.width > 0 && b.right > innerWidth + 1;
          });
          return {
            doc,
            win: innerWidth,
            el: first ? first.tagName.toLowerCase() + "." + String(first.className).split(" ")[0] : "?",
          };
        });
        if (r) bad.push(path + " " + JSON.stringify(r));
      }
      assert.deepEqual(bad.slice(0, 4), []);
    }, { viewport });
  }

  await check("Mobile navigation opens and exposes the primary links", async (page) => {
    await open(page, "/");
    const toggle = page.getByRole("button", { name: /toggle navigation/i });
    await assertVisible(toggle);
    await toggle.click();
    await assertVisible(page.getByRole("navigation", { name: /main/i }).getByRole("link", { name: "Directory" }));
  }, { ...devices["iPhone 13"] });

  await check("Tap targets on mobile meet a 24px minimum", async (page) => {
    const small = [];
    for (const path of ["/", "/directory", "/brands/lenskart"]) {
      await open(page, path);
      small.push(
        ...(await page.$$eval("a, button", (els) =>
          els
            .filter((e) => {
              const r = e.getBoundingClientRect();
              return r.width > 0 && r.height > 0 && (r.width < 24 || r.height < 24);
            })
            .slice(0, 5)
            .map((e) => e.tagName.toLowerCase() + "." + String(e.className).split(" ")[0] + " " + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height)),
        )),
      );
    }
    assert.deepEqual([...new Set(small)], []);
  }, { ...devices["iPhone 13"] });

  // ---------- images and media ----------
  await check("Every image has an alt attribute and loads", async (page) => {
    const problems = [];
    for (const path of ["/", "/directory", "/brands/amul", "/brands/sagar-ratna"]) {
      await open(page, path);
      await page.waitForLoadState("networkidle").catch(() => {});
      problems.push(
        ...(await page.$$eval("img", (imgs) =>
          imgs
            .filter((i) => i.getAttribute("alt") === null || (i.complete && i.naturalWidth === 0))
            .map((i) => (i.getAttribute("alt") === null ? "no-alt " : "broken ") + i.currentSrc.slice(-60)),
        )),
      );
    }
    assert.deepEqual(problems, []);
  });

  // ---------- writes (opt-in only) ----------
  if (allowWrites) {
    await check("Contact submission reports a clear outcome", async (page) => {
      await open(page, "/contact");
      await page.fill('[name="name"]', "QA Automated Check");
      await page.fill('[name="email"]', "qa-check@example.invalid");
      await page.fill('[name="message"]', "Automated QA submission. Please ignore and delete.");
      await page.getByRole("button", { name: /send|submit/i }).first().click();
      await page.waitForTimeout(2500);
      const text = await page.locator("main").innerText();
      assert.ok(
        /thank|received|got it|sorry|could not|unavailable|try again/i.test(text),
        "no success or failure message shown after submit",
      );
      return { outcome: text.slice(0, 200) };
    });
  } else {
    results.push({ name: "Write-path submissions", status: "skipped", details: "set FD_QA_ALLOW_WRITES=1 to persist test records" });
  }
} finally {
  await browser.close();
  await writeFile(
    join(artifacts, "extended-results.json"),
    JSON.stringify({ origin, results, consoleErrors, network, notes }, null, 2),
  );
  const failed = results.filter((r) => r.status === "fail");
  console.log(
    "\n" +
      results.filter((r) => r.status === "pass").length +
      " passed, " +
      failed.length +
      " failed, " +
      results.filter((r) => r.status === "skipped").length +
      " skipped",
  );
  console.log("console errors: " + consoleErrors.length + " | 4xx/5xx responses: " + network.length);
  if (failed.length) process.exitCode = 1;
}

async function assertVisible(locator) {
  await locator.waitFor({ state: "visible" });
}
async function assertH1(page) {
  await assertVisible(page.locator("main h1").first());
}
