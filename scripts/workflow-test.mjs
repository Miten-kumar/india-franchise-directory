import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const base =
  process.env.TEST_SITE_URL ||
  process.env.NEXT_PUBLIC_SITE_URL ||
  "http://localhost:3000";
for (const value of [url, base])
  if (
    !value ||
    !["localhost", "127.0.0.1", "[::1]"].includes(new URL(value).hostname)
  )
    throw Error(
      "This workflow test requires a loopback app and Supabase project.",
    );
const settings = { auth: { persistSession: false, autoRefreshToken: false } };
const service = createClient(
  url,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  settings,
);
const anon = createClient(
  url,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  settings,
);
const marker = randomUUID(),
  slug = "workflow-" + marker,
  name = "Workflow " + marker.slice(0, 8);
const email = slug + "@example.test",
  password = randomBytes(24).toString("base64url");
const source = "https://example.test/franchise",
  today = new Date().toISOString().slice(0, 10);
let browser, userId;
async function getValue(query) {
  const { data, error } = await query;
  if (error) throw Error(error.message);
  return data;
}
try {
  const user = await getValue(
    service.auth.admin.createUser({ email, password, email_confirm: true }),
  );
  userId = user.user.id;
  await getValue(service.from("directory_admins").insert({ user_id: userId }));
  browser = await chromium.launch({
    channel: process.env.TEST_BROWSER_CHANNEL || undefined,
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  const visitor = await browser.newPage();
  visitor.setDefaultTimeout(20000);
  await page.goto(base + "/admin/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("link", { name: "Review research drafts" }).click();
  assert.equal(
    await page.getByLabel("Review status").inputValue(),
    "ready_for_admin_review",
  );
  await visitor.goto(base + "/admin/research");
  assert.equal(new URL(visitor.url()).pathname, "/admin/login");
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await page.getByRole("link", { name: "Import CSV" }).click();
  const csv = [
    "name,slug,category,website,description,source_url,source_label,checked",
    [
      name,
      slug,
      "Services",
      source,
      "Local workflow fixture",
      source,
      "Fictional local test evidence",
      today,
    ].join(","),
  ].join("\n");
  await page.getByLabel("Or paste CSV").fill(csv);
  await page
    .getByRole("button", { name: "Validate and import drafts" })
    .click();
  await page
    .getByRole("status")
    .filter({ hasText: "1 draft imported" })
    .waitFor();
  assert.equal(
    (await getValue(anon.from("brands").select("slug").eq("slug", slug)))
      .length,
    0,
  );
  assert.equal((await visitor.goto(base + "/brands/" + slug)).status(), 404);
  await page.getByLabel("Or paste CSV").fill(csv);
  await page
    .getByRole("button", { name: "Validate and import drafts" })
    .click();
  await page.getByRole("alert").filter({ hasText: "Duplicate" }).waitFor();
  await page.goto(base + "/admin/research?after=" + slug.slice(0, -1));
  await page.getByLabel("Review status").selectOption("check_programme_evidence");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await page.waitForURL(
    (url) =>
      url.searchParams.get("tier") === "check_programme_evidence" &&
      !url.searchParams.has("after"),
  );
  await page.goto(
    base + "/admin/research?tier=check_programme_evidence&after=" + slug.slice(0, -1),
  );
  await page.getByRole("link", { name, exact: true }).click();
  async function entry(section, fill) {
    const block = page
      .locator("details")
      .filter({ has: page.locator("summary", { hasText: section }) });
    await block.locator("summary").click();
    await block.getByRole("button", { name: "Add entry" }).click();
    await fill(block);
  }
  await entry("Franchise models", async (g) => {
    await g.getByLabel("Model name").fill("Test store");
    await g.getByLabel("Source URL", { exact: true }).fill(source);
    await g.getByLabel("Minimum total setup").fill("300000");
  });
  await entry("New franchise territories", async (g) => {
    await g.getByLabel("State or UT").press("ArrowDown");
    await page.getByRole("option", { name: "Kerala", exact: true }).click();
    await g.getByLabel("City or territory").fill("Kochi");
    await g.getByLabel("Availability", { exact: true }).press("ArrowDown");
    await page.getByRole("option", { name: "open", exact: true }).click();
    await g.getByLabel("Availability source URL").fill(source);
  });
  await page.getByLabel("I reviewed the first-party evidence").check();
  await page.getByRole("button", { name: "Publish profile" }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Saved as published" })
    .waitFor();
  await visitor.goto(
    base +
      "/directory?q=" +
      slug.slice(9, 17) +
      "&state=Kerala&city=Kochi&category=Services&budget=500000&availability=open",
  );
  await visitor
    .getByRole("heading", { name: "1 franchise", exact: true })
    .waitFor();
  await visitor.getByRole("link", { name, exact: true }).click();
  await visitor
    .getByRole("button", { name: "Add to compare", exact: true })
    .click();
  await visitor.getByRole("link", { name: "Review this profile" }).click();
  await visitor.getByLabel("Your name").fill("Local Representative");
  await visitor.getByLabel("Role at the brand").fill("Local test");
  await visitor.getByLabel("Work email").fill(email);
  await visitor
    .getByLabel("Details", { exact: true })
    .fill("Confirming the test store model only.");
  await visitor.getByRole("button", { name: "Submit review" }).click();
  await visitor
    .getByRole("status")
    .filter({ hasText: "Review received" })
    .waitFor();
  const published = await getValue(
    anon.from("brands").select("confirmation").eq("slug", slug).single(),
  );
  assert.equal(published.confirmation, null);
  assert.ok((await anon.from("brand_reviews").select("*")).error);
  await page.goto(base + "/admin/reviews");
  const review = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: slug, exact: true }) });
  await review.getByLabel("Decision").press("ArrowDown");
  await page
    .getByRole("option", {
      name: "Record authorised confirmation",
      exact: true,
    })
    .click();
  await review
    .getByLabel("How did you verify")
    .fill("Local workflow test authority record.");
  await review
    .getByLabel("Confirmed claims shown publicly")
    .fill("Test store model only.");
  await review.getByLabel("Date confirmed").fill(today);
  await review.getByRole("button", { name: "Save decision" }).click();
  await review.waitFor({ state: "detached" });
  await visitor.goto(base + "/brands/" + slug);
  await visitor.getByText("Test store model only.", { exact: true }).waitFor();
  await visitor.goto(base + "/compare");
  await visitor.getByRole("link", { name, exact: true }).waitFor();
  await page.goto(base + "/admin/edit/" + slug);
  await page.getByRole("button", { name: "Unpublish to draft" }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Saved as draft" })
    .waitFor();
  assert.equal((await visitor.goto(base + "/brands/" + slug)).status(), 404);
  assert.equal(
    (
      await getValue(
        anon.from("franchise_territories").select("*").eq("brand_slug", slug),
      )
    ).length,
    0,
  );
  console.log(
    "Passed real Supabase Auth, validated CSV import, duplicate detection, draft privacy, publication, filtered discovery, comparison, anonymous review, moderation and unpublication.",
  );
} finally {
  await browser?.close();
  await getValue(service.from("brand_reviews").delete().eq("brand_slug", slug));
  await getValue(service.from("brands").delete().eq("slug", slug));
  if (userId) await getValue(service.auth.admin.deleteUser(userId));
}
