import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
test("Phase 1 migrations, publication scope, and database authorization", async () => {
  const db = new PGlite({ extensions: { pg_trgm } });
  try {
    const base = new URL("../", import.meta.url);
    await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text,primary key(bucket_id,name));
alter table storage.objects enable row level security;
grant usage on schema storage to anon,authenticated;
grant select,insert,delete on storage.objects to anon,authenticated;
create function storage.foldername(object_name text) returns text[] language sql immutable as $$
  select (string_to_array(object_name,'/'))[1:cardinality(string_to_array(object_name,'/'))-1]
$$;
create schema auth;
create table auth.users(id uuid primary key);
grant usage on schema auth to anon,authenticated,service_role;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),current_user::text) $$;
`);
    for (const name of (
      await readdir(new URL("supabase/migrations", base))
    ).sort()) {
      await db.exec(
        await readFile(new URL("supabase/migrations/" + name, base), "utf8"),
      );
    }
    const curated = JSON.parse(
      await readFile(new URL("data/brands.json", base), "utf8"),
    ).slice(0, 3);
    const [first, second, third] = curated;
    const admin = "10000000-0000-0000-0000-000000000001",
      owner = "20000000-0000-0000-0000-000000000002",
      outsider = "30000000-0000-0000-0000-000000000003";
    await db.exec(`insert into auth.users(id) values ('${admin}'),('${owner}'),('${outsider}');
insert into public.directory_admins values ('${admin}');`);
    for (const [index, brand] of curated.entries()) {
      const { slug, locations, territories, ...profile } = brand;
      if (!index)
        profile.aliases = [
          { name: "Local Alias", source: profile.sources[0].url },
        ];
      if (!index)
        profile.models = [
          {
            name: "FOFO Test Format",
            source: profile.sources[0].url,
            minInvestment: 100000,
          },
        ];
      await db.query(
        "insert into public.brands(slug,profile,status,reviewed) values($1,$2::jsonb,$3,true)",
        [slug, JSON.stringify(profile), index === 2 ? "draft" : "published"],
      );
      for (const location of locations.slice(0, 1)) {
        await db.query(
          "insert into public.outlet_locations(brand_slug,state,city,source) values($1,$2,$3,$4)",
          [slug, location.state, location.city, location.source],
        );
      }
      for (const territory of territories.slice(0, 1)) {
        await db.query(
          "insert into public.franchise_territories(brand_slug,state,city,status,source) values($1,$2,$3,$4,$5)",
          [
            slug,
            territory.state,
            territory.city || null,
            territory.status,
            territory.source,
          ],
        );
      }
      if (index === 2)
        await db.query(
          "insert into public.brand_previews(slug,name,category,revision) values($1,$2,$3,1)",
          [slug, profile.name, profile.category],
        );
    }
    const one = async <T = unknown>(
      statement: string,
      params: unknown[] = [],
    ) => (await db.query<{ value: T }>(statement, params)).rows[0].value;
    const role = async (
      name: "anon" | "authenticated" | "service_role",
      user = "",
    ) => {
      await db.exec("reset role; set role " + name);
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
        user,
      ]);
    };
    await db.query(
      "insert into public.brand_outlets(brand_slug,outlet_key,name,state,city,district,address,source,checked_on,listing_status) values($1,'fixture-outlet','Test outlet','Goa','Test City','Test District','1 Test address','https://example.com/outlet',current_date,'listed')",
      [first.slug],
    );
    await role("anon");
    const summary = await one<{ published: number; outlets: number }>(
      "select public.catalogue_summary() value",
    );
    assert.equal(summary.published, 2);
    assert.equal(summary.outlets, 1);
    assert.deepEqual(
      await one("select public.published_districts('Goa') value"),
      ["Test District"],
    );
    assert.equal(
      (
        await one<{ total: number }>(
          "select public.directory_page($1::jsonb,1) value",
          [JSON.stringify({ district: "Test District" })],
        )
      ).total,
      1,
    );
    assert.equal(
      (
        await one<{ total: number }>(
          "select public.directory_page($1::jsonb,1) value",
          [JSON.stringify({ district: "Test District", availability: "open" })],
        )
      ).total,
      0,
    );
    assert.equal(
      await one("select public.verified_franchisor_count() value"),
      0,
    );
    assert.equal(
      (
        await one<{ rows: { slug: string }[]; total: number }>(
          "select public.directory_page($1::jsonb,1) value",
          [JSON.stringify({ q: "local alias" })],
        )
      ).rows[0].slug,
      first.slug,
    );
    assert.equal(
      (
        await one<{ rows: { slug: string }[]; total: number }>(
          "select public.directory_page($1::jsonb,1) value",
          [JSON.stringify({ investment: "1-to-5-lakh", model: "fofo" })],
        )
      ).rows[0].slug,
      first.slug,
    );
    assert.equal(
      (
        await one<{ rows: { slug: string }[]; total: number }>(
          "select public.directory_page($1::jsonb,1) value",
          [JSON.stringify({ q: third.name, published: "1" })],
        )
      ).total,
      0,
    );
    await assert.rejects(
      db.query("select * from public.contact_enquiries"),
      /permission denied/,
    );
    await assert.rejects(
      db.query(
        "select public.receive_public_submission('contact','{}',repeat('c',64),repeat('e',64))",
      ),
      /permission denied/,
    );
    await role("service_role");
    const waitlist = JSON.stringify({
      category: "book",
      name: "A Tester",
      email: "tester@example.com",
    });
    for (let i = 0; i < 3; i++)
      assert.equal(
        await one(
          "select public.receive_public_submission('waitlist',$1,repeat('c',64),repeat('e',64)) value",
          [waitlist],
        ),
        true,
      );
    assert.equal(
      await one(
        "select public.receive_public_submission('waitlist',$1,repeat('c',64),repeat('e',64)) value",
        [waitlist],
      ),
      false,
    );
    assert.equal(
      await one(
        "select public.receive_public_submission('contact',$1,repeat('c',64),repeat('e',64)) value",
        [
          JSON.stringify({
            category: "general",
            name: "A Tester",
            email: "tester@example.com",
            message: "Test enquiry with details.",
          }),
        ],
      ),
      true,
    );
    for (let i = 0; i < 3; i++)
      await one(
        "select public.record_catalogue_event('zero_results','{\"keyword\":\"regional brand\"}',repeat('c',64)) value",
      );
    await role("authenticated", owner);
    await assert.rejects(
      db.query(
        "select public.submit_owner_claim($1,'Example Company','A documented test claim')",
        [first.slug],
      ),
      /closed/,
    );
    assert.equal(
      await one("select count(*)::int value from public.waitlist_interests"),
      0,
    );
    await assert.rejects(
      db.query("select public.catalogue_analytics(30)"),
      /Admin access/,
    );
    await db.exec(
      "reset role; update private.owner_portal_settings set claims_enabled=true;",
    );
    await role("authenticated", owner);
    await db.query(
      "select public.submit_owner_claim($1,'Example Company','A documented test claim')",
      [first.slug],
    );
    assert.equal(
      await one("select count(*)::int value from public.franchisor_brands"),
      0,
    );
    await role("authenticated", admin);
    assert.equal(
      await one("select count(*)::int value from public.waitlist_interests"),
      1,
    );
    assert.equal(
      await one("select count(*)::int value from public.contact_enquiries"),
      1,
    );
    const analytic = await one<{
      daily: { kind: string; total: number }[];
      top: { dimension: string; total: number }[];
    }>("select public.catalogue_analytics(30) value");
    assert.equal(
      analytic.daily.find(({ kind }) => kind === "waitlist")?.total,
      1,
    );
    assert.equal(
      analytic.top.find(({ dimension }) => dimension === "keyword")?.total,
      3,
    );
    const claim = await one("select id value from public.brand_owner_claims");
    await db.query(
      "select public.review_owner_claim($1,true,'Verified test authority independently','https://example.com/authority')",
      [claim],
    );
    assert.equal(
      await one("select public.verified_franchisor_count() value"),
      1,
    );
    await role("authenticated", owner);
    assert.equal(
      await one("select count(*)::int value from public.franchisor_brands"),
      1,
    );
    await db.query(
      "select public.submit_owner_update($1,'investment','Update evidence proposed','https://example.com/source')",
      [first.slug],
    );
    await assert.rejects(
      db.query(
        "select public.submit_owner_update($1,'investment','Update evidence proposed','https://example.com/source')",
        [second.slug],
      ),
      /insufficient_privilege/,
    );
    const asset = first.slug + "/" + owner + "/review.png";
    await db.query(
      "insert into storage.objects values('brand-owner-logo-review',$1)",
      [asset],
    );
    await db.query(
      "select public.submit_owner_logo($1,'Authorized test logo upload','https://example.com/logo',$2)",
      [first.slug, asset],
    );
    assert.equal(
      await one("select count(*)::int value from storage.objects"),
      1,
    );
    await role("authenticated", outsider);
    assert.equal(
      await one("select count(*)::int value from storage.objects"),
      0,
    );
    await assert.rejects(
      db.query(
        "insert into storage.objects values('brand-owner-logo-review',$1)",
        [first.slug + "/" + outsider + "/other.png"],
      ),
      /row-level security/,
    );
    assert.equal(
      await one("select count(*)::int value from public.franchisor_brands"),
      0,
    );
    assert.equal(
      await one("select count(*)::int value from public.brand_owner_updates"),
      0,
    );
    assert.equal(
      await one("select count(*)::int value from public.brand_owner_claims"),
      0,
    );
    await role("authenticated", admin);
    const update = await one(
      "select id value from public.brand_owner_updates where field='investment'",
    );
    await db.query(
      "select public.review_owner_update($1,true,'Reviewed the supplied evidence')",
      [update],
    );
    assert.equal(
      await one("select revision value from public.brands where slug=$1", [
        first.slug,
      ]),
      1,
    );
  } finally {
    await db.close();
  }
});
