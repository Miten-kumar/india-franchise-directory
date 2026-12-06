import { readFile } from "node:fs/promises";
import pg from "pg";
import { z } from "zod";
import { dateOnly, httpUrl, states } from "../lib/catalog";

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const sourceUrl = httpUrl.refine((value) => {
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password;
}, "Use a public HTTPS source URL");
const outlet = z.strictObject({
  brand_slug: slug,
  outlet_key: slug,
  name: z.string().trim().min(1).max(200),
  state: z.enum(states),
  city: z.string().trim().min(1).max(150),
  district: z.string().trim().min(1).max(150).optional(),
  address: z.string().trim().min(5).max(500),
  source: sourceUrl,
  checked_on: dateOnly,
  listing_status: z.enum(["listed", "temporarily_closed", "permanently_closed"]),
  ownership: z.enum(["undisclosed", "company", "franchise"]).default("undisclosed"),
});

async function run() {
  const [file, mode, ...extra] = process.argv.slice(2);
  if (!file || (mode && mode !== "--apply") || extra.length) {
    throw new Error("Usage: npm run outlets:import -- OUTLETS.json [--apply]");
  }
  const input = z.array(outlet).min(1).parse(JSON.parse(await readFile(file, "utf8")));
  input.sort((first, second) =>
    first.brand_slug.localeCompare(second.brand_slug) || first.outlet_key.localeCompare(second.outlet_key),
  );
  const keys = new Set(input.map((row) => `${row.brand_slug}/${row.outlet_key}`));
  if (keys.size !== input.length) throw new Error("Duplicate outlet keys in input");
  const connectionString = process.env.COLLECTOR_DATABASE_URL;
  if (!connectionString) throw new Error("Set COLLECTOR_DATABASE_URL to the catalogue database");

  const db = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000 });
  try {
    await db.connect();
    await db.query("begin");
    let saved = 0;
    for (let offset = 0; offset < input.length; offset += 1000) {
      const result = await db.query(
        `insert into public.brand_outlets as current_outlet
           (brand_slug, outlet_key, name, state, city, district, address, source, checked_on, listing_status, ownership)
         select brand_slug, outlet_key, name, state, city, district, address, source, checked_on, listing_status, ownership
         from jsonb_to_recordset($1) as batch(
           brand_slug text, outlet_key text, name text, state text, city text, district text, address text,
           source text, checked_on date, listing_status text, ownership text
         )
         order by brand_slug, outlet_key
         on conflict (brand_slug, outlet_key) do update set
           name = excluded.name, state = excluded.state, city = excluded.city,
           district = coalesce(excluded.district,current_outlet.district),
           address = excluded.address, source = excluded.source, checked_on = excluded.checked_on,
           listing_status = excluded.listing_status, ownership = excluded.ownership
         where excluded.checked_on >= current_outlet.checked_on
           and (excluded.name,excluded.state,excluded.city,coalesce(excluded.district,current_outlet.district),
             excluded.address,excluded.source,excluded.checked_on,excluded.listing_status,excluded.ownership)
             is distinct from (current_outlet.name,current_outlet.state,current_outlet.city,current_outlet.district,
             current_outlet.address,current_outlet.source,current_outlet.checked_on,current_outlet.listing_status,current_outlet.ownership)`,
        [JSON.stringify(input.slice(offset, offset + 1000))],
      );
      saved += result.rowCount ?? 0;
    }
    await db.query(mode ? "commit" : "rollback");
    console.log(JSON.stringify({ input: input.length, written: mode ? saved : 0, wouldWrite: saved, dryRun: !mode }));
  } finally {
    await db.end();
  }
}

run().catch((error: unknown) => {
  if (error instanceof z.ZodError) {
    for (const issue of error.issues) {
      console.error(`Outlet input ${issue.path.join(".")}: ${issue.message}`);
    }
  } else {
    console.error(error instanceof Error ? error.message : "Outlet import failed");
  }
  process.exitCode = 1;
});
