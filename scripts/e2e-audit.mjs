import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, devices } from "playwright";
import { createClient } from "@supabase/supabase-js";

const origin = new URL(process.env.FD_QA_ORIGIN || "http://localhost:3001").origin;
assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname), "QA must run against a local app");
const dataUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert.ok(dataUrl && publicKey, "Configure the real catalogue's public API");
const db = createClient(dataUrl, publicKey, { auth: { persistSession: false } });
const artifacts = process.env.FD_QA_ARTIFACTS || "/tmp/franchisedekho-public-qa";
await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch();
const results = [], metrics = {}, network = [], consoleErrors = [];
const reportUrl = (value) => {
  const url = new URL(value);
  return url.origin === origin ? url.pathname : url.hostname + url.pathname;
};
const get = async (promise) => {
  const result = await promise;
  if (result.error) throw Error(result.error.message);
  return result.data;
};
async function context(options) {
  const ctx = await browser.newContext({ extraHTTPHeaders: { DNT: "1" }, ...options });
  const page = await ctx.newPage();
  page.setDefaultTimeout(11000);
  page.on("pageerror", (error) => consoleErrors.push({ route: new URL(page.url()).pathname, error: error.message }));
  page.on("response", (response) => {
    if (response.status() >= 400 && new URL(response.url()).origin === origin)
      network.push({ status: response.status(), method: response.request().method(), path: reportUrl(response.url()) });
  });
  return { ctx, page };
}
async function check(name, fn, options) {
  if (process.env.FD_QA_CASE_REGEX && !new RegExp(process.env.FD_QA_CASE_REGEX).test(name)) return;
  const { ctx, page } = await context(options);
  try {
    const details = await fn(page, ctx);
    results.push({ name, status: "pass", ...(details && { details }) });
    console.log("PASS", name);
  } catch (error) {
    const screenshot = name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".png";
    await page.screenshot({ path: join(artifacts, screenshot), timeout: 3500, animations: "disabled" }).catch(() => {});
    results.push({ name, status: "fail", error: String(error.message), screenshot });
    console.log("FAIL", name, String(error.message).split("\n")[0]);
  } finally {
    await ctx.close();
  }
}
const open = (page, path) => page.goto(origin + path, { waitUntil: "domcontentloaded", timeout: 15000 });
const heading = (page, name) => page.getByRole("heading", { level: 1, name, exact: true });
const text = (page, value) => page.getByText(value, { exact: true });
const assertVisible = async (locator) => locator.first().waitFor();
const brandCards = (page) => page.locator("article.brand-card h3 a");
const number = (value) => Number(value.replaceAll(",", ""));
const total = async (page) => {
  const match = (await page.locator(".directory-result-heading h2").innerText()).match(/^([\d,]+) brands?$/);
  assert.ok(match);
  return number(match[1]);
};
const sample = (await get(db.from("brands").select("slug,profile,status").eq("status","published").in("slug",["lenskart","chai-sutta-bar","amul","dr-lal-pathlabs","eurokids","dtdc","fnp","karak-chaa"])));
const profiles = Object.fromEntries(sample.map(({ slug,profile }) => [slug,profile]));
const published = await db.from("brands").select("slug",{head:true,count:"exact"}).eq("status","published");
const previews = await db.from("brand_previews").select("slug,name",{count:"exact"}).order("slug").limit(1);
const outlets = await get(db.from("brand_outlets").select("brand_slug,outlet_key,city,state,address,source,ownership").eq("listing_status","listed").order("brand_slug").limit(1000));
assert.ifError(published.error);
assert.ifError(previews.error);
assert.ok(published.count >= 21);
const preview = previews.data[0];
const [knownOutlet] = outlets;
const cardNames = async (page) => brandCards(page).allTextContents();
const catalogueCount = (page,label) => page.locator(".coverage-grid > div").filter({has:page.locator("dt").getByText(label,{exact:true})}).locator("dd");
try {
  await check("Homepage counters navigation and footer", async (page) => {
    const response = await open(page,"/");
    assert.equal(response.status(),200);
    await assertVisible(page.getByRole("heading",{name:"Catalogue coverage"}));
    assert.equal(number(await catalogueCount(page,"Published brands").innerText()),published.count);
    assert.equal(number(await catalogueCount(page,"Documented outlet addresses").innerText()),outlets.length);
    // The redesigned header carries Directory, the Categories menu, the
    // booking waitlist CTA and the comparison tray; search lives in the hero
    // console and in the directory filter panel.
    for(const label of ["Directory","Categories","Add your brand","Compare"])
      await assertVisible(page.locator("header").getByRole("link",{name:new RegExp(label,"i")}));
    for(const label of ["About","Contact","Privacy","Add your brand","Booking waitlist","Admin dashboard"])
      await assertVisible(page.locator("footer").getByRole("link",{name:label,exact:true}));
    await page.locator("header").getByRole("link",{name:"Categories",exact:true}).click();
    await page.waitForURL(url=>url.hash==="#categories");
    return { published:published.count, previews:previews.count, outlets:outlets.length };
  });

  await check("About privacy contact topics and email fallback", async (page) => {
    await open(page,"/about");
    await assertVisible(heading(page,"About FranchiseDekho"));
    await page.getByRole("link",{name:"Send a correction"}).click();
    await page.waitForURL(url=>url.searchParams.get("topic")==="correction");
    assert.equal(await page.getByLabel("Topic").inputValue(),"correction");
    assert.equal(await page.getByRole("link",{name:"mitup7869@gmail.com"}).getAttribute("href"),"mailto:mitup7869@gmail.com");
    await open(page,"/contact?topic=unrecognized");
    assert.equal(await page.getByLabel("Topic").inputValue(),"general");
    assert.equal(await page.getByLabel("Topic").locator("option").count(),7);
    await open(page,"/privacy");
    await assertVisible(heading(page,"Privacy and data use"));
    await assertVisible(page.getByRole("heading",{name:"Directory analytics"}));
  });

  await check("Waitlist booking listing selling owner and marketplace entry points", async (page) => {
    await open(page,"/");
    await page.locator("footer").getByRole("link",{name:"Add your brand"}).click();
    assert.equal(await page.getByLabel("I’m interested in").inputValue(),"list");
    for(const name of ["book","buy","sell","owner","marketplace","list"]){
      await open(page,"/booking?interest="+name);
      assert.equal(await page.getByLabel("I’m interested in").inputValue(),name);
    }
    assert.equal(await page.getByLabel("I’m interested in").locator("option").count(),6);
    assert.equal(await page.getByRole("button",{name:/pay|buy now|book now/i}).count(),0);
    await open(page,"/booking?interest=unrecognized");
    assert.equal(await page.getByLabel("I’m interested in").inputValue(),"book");
  });

  await check("Live directory ranking aliases autocomplete and empty search", async (page) => {
    await open(page,"/");
    const search = page.getByRole("combobox",{name:"Search brands or categories"});
    await search.fill("Lenska");
    await assertVisible(page.getByRole("option",{name:/Lenskart/}));
    await search.press("ArrowDown");
    await search.press("Enter");
    await page.waitForURL(/directory\?q=Lenskart/);
    // The directory streams its results, so wait for the first card rather
    // than reading the loading state.
    await assertVisible(brandCards(page));
    assert.equal((await cardNames(page))[0],profiles.lenskart.name);
    for(const [query,slug] of [["Lenscart","lenskart"],["Ferns N Petals","fnp"],["Kadak Chaa","karak-chaa"]]){
      await open(page,"/directory?"+new URLSearchParams({q:query}));
      assert.equal((await cardNames(page))[0],profiles[slug].name);
    }
    await open(page,"/directory?q=zzfranchisedeokhoNoMatch20440");
    await assertVisible(text(page,"No matching franchises"));
    await page.getByRole("link",{name:"Clear filters"}).click();
    await page.waitForURL(url=>url.pathname==="/directory"&&!url.search);
  });

  await check("Real city state budget availability and published filters", async (page) => {
    await open(page,"/directory?state=Karnataka&city=Bengaluru&budget=2500000");
    assert.ok(await total(page)>0);
    assert.ok((await cardNames(page)).includes(profiles["chai-sutta-bar"].name));
    assert.ok(!(await cardNames(page)).includes(profiles.lenskart.name));
    await page.getByRole("link",{name:"Remove filter Up to ₹25 lakh"}).click();
    await page.waitForURL(url=>url.searchParams.get("city")==="Bengaluru"&&!url.searchParams.has("budget"));
    assert.ok(await total(page)>0);
    await open(page,"/directory?published=1");
    assert.equal(await total(page),published.count);
    await open(page,"/directory?availability=open&published=1");
    assert.ok(await total(page)>0);
    await open(page,"/directory?state=Karnataka&city=zz-non-existing-city&availability=open");
    assert.equal(await total(page),0);
  });

  await check("Sorting pagination grouping and deep links", async (page) => {
    await open(page,"/directory?sort=name");
    const all = await total(page);
    assert.equal(all,published.count+previews.count);
    const first = await cardNames(page);
    await page.getByRole("link",{name:"Next",exact:true}).click();
    await page.waitForURL(url=>url.searchParams.get("page")==="2"&&url.searchParams.get("sort")==="name");
    const second = await cardNames(page);
    assert.notDeepEqual(first,second);
    for(const name of second) assert.ok(!first.includes(name));
    await page.getByRole("link",{name:"Previous",exact:true}).click();
    await page.waitForURL(url=>!url.searchParams.has("page"));
    await open(page,"/directory?sort=updated&group=category&page=999999");
    await assertVisible(text(page,"Grouped by category on this page"));
    assert.match(await page.getByRole("navigation",{name:"Pagination"}).innerText(),new RegExp("Page "+Math.ceil(all/12)+" of "+Math.ceil(all/12)));
  });

  await check("Every category and investment landing page", async (page) => {
    const paths = ["food-beverage","retail","education","health-wellness","services","other"].map(x=>"/categories/"+x)
      .concat(["under-1-lakh","1-to-5-lakh","5-to-10-lakh","10-to-20-lakh","20-to-50-lakh","50-lakh-to-1-crore","above-1-crore"].map(x=>"/investment/"+x));
    const observed = [];
    for(const path of paths) {
      await open(page,path);
      const value = await total(page);
      assert.ok(value > 0,path);
      observed.push({ path, results:value });
    }
    return observed;
  });

  await check("Location grouping city links and unknown location", async (page) => {
    await open(page,"/");
    const section = page.getByRole("heading",{name:"Explore by state and city"}).locator("..");
    const viewAll = section.getByRole("button",{name:/View all locations/});
    if (await viewAll.count()) await viewAll.click();
    await section.getByRole("button",{name:/Karnataka/}).click();
    assert.equal(await section.locator('[aria-expanded="true"]').count(),1);
    await section.getByRole("link",{name:"All franchises in Karnataka"}).click();
    await assertVisible(heading(page,"Franchises in Karnataka"));
    await open(page,"/locations/karnataka/bengaluru");
    await assertVisible(heading(page,"Franchises in Bengaluru"));
    assert.equal(await page.locator('input[name="city"]').inputValue(),"Bengaluru");
    await open(page,"/locations/karnataka/invalid-qa-city");
    await assertVisible(heading(page,"Page unavailable"));
  });

  await check("Published profile evidence costs and official CTA", async (page) => {
    const slug="eurokids";
    await open(page,"/brands/"+slug);
    await assertVisible(heading(page,profiles[slug].name));
    await assertVisible(page.getByRole("heading",{name:"Franchise models"}));
    await assertVisible(page.getByRole("heading",{name:"Training and support"}));
    await assertVisible(page.getByRole("heading",{name:"Sources and check dates"}));
    const official=page.getByRole("link",{name:"Official franchise application"});
    assert.equal(await official.getAttribute("href"),profiles[slug].application);
    assert.equal(await official.getAttribute("target"),"_blank");
    const sources = await page.locator("#sources ol a").evaluateAll(links=>links.map(a=>a.href));
    assert.deepEqual(sources,profiles[slug].sources.map(({url})=>url));
    for(const href of await page.locator('a[href^="#source-"]').evaluateAll(links=>links.map(a=>a.getAttribute("href"))))
      assert.equal(await page.locator(href).count(),1);
    await page.getByRole("link",{name:"Review this profile"}).first().click();
    await assertVisible(heading(page,"Review "+profiles[slug].name));
    for(const field of ["Your name","Role at the brand","Work email","Details"]) await assertVisible(page.getByLabel(field,{exact:true}));
  });

  await check("Outlet addresses and territory separation", async (page) => {
    assert.ok(knownOutlet);
    await open(page,"/brands/"+knownOutlet.brand_slug);
    await page.locator("summary").filter({hasText:"Documented branch addresses"}).click();
    await assertVisible(page.getByRole("link",{name:"Official outlet listing"}));
    await assertVisible(page.getByRole("heading",{name:"New franchise territories"}));
    const branchLinks = await page.getByRole("link",{name:"Official outlet listing"}).evaluateAll(links=>links.map(a=>a.href));
    assert.ok(branchLinks.every(link=>link.startsWith("https://")));
    return { profile:knownOutlet.brand_slug, displayedAddresses:branchLinks.length };
  });

  await check("Research preview privacy metadata and API exclusion", async (page,ctx) => {
    assert.ok(preview);
    await open(page,"/brands/"+preview.slug);
    await assertVisible(heading(page,preview.name));
    assert.match(await page.locator('meta[name="robots"]').getAttribute("content"),/noindex/);
    assert.equal(await page.getByRole("heading",{name:"Franchise models"}).count(),0);
    assert.equal((await ctx.request.get(origin+"/api/v1/brands/"+preview.slug)).status(),404);
  });

  await check("Unknown brand hard and soft 404 behavior", async (page,ctx) => {
    const response = await open(page,"/brands/e2e-known-missing-brand");
    await assertVisible(heading(page,"Page unavailable"));
    assert.equal(response.status(),404,"A missing profile returned a soft 404");
    const api=await ctx.request.get(origin+"/api/v1/brands/e2e-known-missing-brand");
    assert.equal(api.status(),404);
  });

  await check("Compare limit persistence removal and missing values", async (page) => {
    for(const slug of ["lenskart","amul","chai-sutta-bar"]){
      await open(page,"/brands/"+slug);
      await page.getByRole("button",{name:"Add to compare",exact:true}).click();
    }
    await open(page,"/brands/dr-lal-pathlabs");
    assert.ok(await page.getByRole("button",{name:"Comparison is full",exact:true}).isDisabled());
    await open(page,"/compare");
    await assertVisible(page.getByRole("columnheader",{name:/Chai Sutta Bar/}));
    assert.equal(await page.getByRole("columnheader").count(),4);
    await page.getByRole("columnheader",{name:/Lenskart/}).getByRole("button",{name:"Remove"}).click();
    await assertVisible(page.getByRole("columnheader",{name:/Amul/}));
    assert.equal(await page.getByRole("columnheader").count(),3);
    await page.getByRole("button",{name:"Clear comparison"}).click();
    await assertVisible(text(page,"Choose your first franchise"));
  });

  await check("Calculator payback no-profit case and reset", async (page) => {
    await open(page,"/calculators");
    await page.getByLabel("Franchise fee (₹)",{exact:true}).fill("100000");
    await page.getByLabel("Monthly revenue (₹)").fill("40000");
    await page.getByLabel("Rent (₹)",{exact:true}).fill("16000");
    await page.getByLabel("Royalty percentage (%)").fill("10");
    await assertVisible(text(page,"5.0 months"));
    await page.getByLabel("Rent (₹)",{exact:true}).fill("65000");
    await assertVisible(text(page,"Unavailable"));
    await page.getByRole("button",{name:"Clear assumptions"}).click();
    assert.equal(await page.getByLabel("Rent (₹)",{exact:true}).inputValue(),"");
  });

  await check("Anonymous admin and brand owner route guards", async (page) => {
    const routes=["/admin","/admin/new","/admin/import","/admin/edit/lenskart","/admin/reviews","/admin/research","/admin/analytics","/admin/inbox","/admin/inbox/export","/admin/owners","/owner"];
    for(const path of routes){
      const response = await open(page,path);
      assert.equal(new URL(page.url()).pathname,path==="/owner"?"/owner/login":"/admin/login",path);
      assert.doesNotMatch(response.headers()["content-type"],/text\/csv/);
    }
    const privateDrafts=await get(db.from("brands").select("slug").eq("status","draft").limit(1));
    assert.equal(privateDrafts.length,0);
    const reviews=await db.from("brand_reviews").select("id").limit(1);
    assert.ok(reviews.error || reviews.data.length===0);
  });

  await check("Discovery API health assets metadata and full sitemap index", async (page,ctx) => {
    const [health,search,locations,profile,manifest,robots,sitemap,ai]=await Promise.all([
      "/api/health","/api/search?q=lenskart","/api/locations?state=Karnataka","/api/v1/brands/lenskart","/manifest.webmanifest","/robots.txt","/sitemap.xml","/llms.txt",
    ].map(path=>ctx.request.get(origin+path)));
    for(const response of [health,search,locations,profile,manifest,robots,sitemap,ai]) assert.equal(response.status(),200,response.url());
    assert.equal((await health.json()).database,"reachable");
    assert.equal((await search.json())[0].value,profiles.lenskart.name);
    assert.ok((await locations.json()).cities.includes("Bengaluru"));
    assert.equal((await profile.json()).name,profiles.lenskart.name);
    const appManifest=await manifest.json();
    assert.equal(appManifest.display,"standalone");
    for(const icon of appManifest.icons) assert.equal((await ctx.request.get(origin+icon.src)).status(),200);
    const paths=[...(await sitemap.text()).matchAll(/<loc>(.+?)<\/loc>/g)].map(([,url])=>new URL(url).pathname);
    assert.equal(new Set(paths).size,paths.length,"Duplicate sitemap URLs");
    assert.equal(paths.filter(path=>path.startsWith("/brands/")).length,published.count);
    assert.ok(!paths.includes("/brands/"+preview.slug));
    assert.match(await robots.text(),/Disallow: \/admin/);
    const headers=(await open(page,"/")).headers();
    assert.equal(headers["x-frame-options"],"DENY");
    assert.equal(headers["x-content-type-options"],"nosniff");
    return { sitemapPaths:paths.length };
  });

  for (const [label, viewport] of [["desktop",{width:1440,height:900}],["tablet",{width:768,height:1024}],["mobile",{width:390,height:844}],["small mobile",{width:320,height:720}]]){
    await check("Responsive "+label,async page=>{
      for(const path of ["/","/directory","/brands/eurokids","/compare","/calculators","/contact","/booking","/admin/login","/owner/login"]){
        await open(page,path);
        await assertVisible(page.locator("main h1"));
        const sizing=await page.evaluate(()=>({width:document.documentElement.scrollWidth,outer:innerWidth}));
        assert.ok(sizing.width<=sizing.outer+1,path+" overflows "+JSON.stringify(sizing));
      }
    },label==="mobile"?{...devices["iPhone 13"]}:{viewport});
  }

  await check("Observed load timings and client routing",async page=>{
    for(const path of ["/","/directory","/brands/lenskart","/compare","/booking"]){
      const start=performance.now();
      await open(page,path);
      await assertVisible(page.locator("main h1"));
      const navigation=await page.evaluate(()=>{const n=performance.getEntriesByType("navigation")[0];return {ttfb:Math.round(n.responseStart),transfer:n.transferSize};});
      metrics[path]={ visibleMs:Math.round(performance.now()-start),...navigation };
    }
  });
  await check("PWA offline public fallback",async(page,ctx)=>{
    await open(page,"/");
    await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),null,{timeout:8000});
    await ctx.setOffline(true);
    await open(page,"/about");
    await assertVisible(heading(page,"You’re offline"));
  });
  const axe=process.env.FD_QA_AXE_PATH;
  if (axe) for(const path of ["/","/directory","/brands/eurokids","/compare","/contact","/booking","/admin/login","/owner/login"]){
    await check("Accessibility "+path,async page=>{
      await open(page,path);
      await assertVisible(page.locator("main h1"));
      await page.addScriptTag({path:axe});
      const findings=await page.evaluate(async()=>(await window.axe.run()).violations.map(v=>({id:v.id,impact:v.impact,selectors:v.nodes.slice(0,5).map(n=>n.target)})));
      assert.deepEqual(findings,[]);
    },{viewport:{width:1440,height:900}});
  }
} finally {
  await browser.close();
  await writeFile(join(artifacts,"results.json"),JSON.stringify({origin,results,metrics,consoleErrors,network},null,2));
  if(results.some(row=>row.status==="fail")) process.exitCode=1;
}
