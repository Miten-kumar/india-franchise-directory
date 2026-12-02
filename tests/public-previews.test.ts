import assert from "node:assert/strict";
import test from "node:test";
import { connect } from "../scripts/collector/store";

test(
  "released previews are searchable with anonymous access and never disclose the private draft",
  { skip: process.env.COLLECTOR_DB_TEST !== "1" },
  async () => {
    const db = await connect();
    try {
      await db.query("begin");
      await db.query("reset role");
      const preview = (
        await db.query(
          "select * from public.brand_previews order by slug limit 1",
        )
      ).rows[0];
      // An empty database has no release cohort. Exercise the lifecycle on an existing
      // real preview in the local integration database.
      assert.ok(
        preview,
        "Load the released preview cohort before running this integration test",
      );
      await db.query("set local role anon");
      assert.equal(
        (
          await db.query("select slug from public.brands where slug=$1", [
            preview.slug,
          ])
        ).rowCount,
        0,
      );
      const page = (
        await db.query("select public.directory_page($1,1) p", [
          JSON.stringify({ q: preview.name }),
        ])
      ).rows[0].p;
      const card = page.rows.find(
        (r: { slug: string }) => r.slug === preview.slug,
      );
      assert.equal(card.kind, "preview");
      assert.deepEqual(Object.keys(card).sort(), [
        "category",
        "kind",
        "name",
        "slug",
      ]);
      for (const filters of [
        { state: "Kerala" },
        { budget: "100000" },
        { availability: "open" },
      ]) {
        const result = (
          await db.query("select public.directory_page($1,1) p", [
            JSON.stringify({ q: preview.name, ...filters }),
          ])
        ).rows[0].p;
        assert.ok(
          result.rows.every((r: { slug: string }) => r.slug !== preview.slug),
        );
      }
      await db.query(
        "select public.submit_brand_review($1,'correction','Test editor','Editor','editor@example.test','Review the identity shown on the public preview',$2)",
        [preview.slug, preview.revision],
      );
      await db.query("reset role");
      assert.equal(
        (
          await db.query(
            "select profile_revision from public.brand_reviews where brand_slug=$1 order by created_at desc limit 1",
            [preview.slug],
          )
        ).rows[0].profile_revision,
        null,
      );
      await db.query(
        "update public.brands set status='published' where slug=$1",
        [preview.slug],
      );
      assert.equal(
        (
          await db.query(
            "select slug from public.brand_previews where slug=$1",
            [preview.slug],
          )
        ).rowCount,
        0,
      );
      await db.query("update public.brands set status='draft' where slug=$1", [
        preview.slug,
      ]);
      await db.query("set local role anon");
      assert.equal(
        (
          await db.query(
            "select slug from public.brands where slug=$1 union all select slug from public.brand_previews where slug=$1",
            [preview.slug],
          )
        ).rowCount,
        0,
      );
    } finally {
      await db.query("rollback");
      await db.end();
    }
  },
);
