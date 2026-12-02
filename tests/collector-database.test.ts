import test from "node:test";
import assert from "node:assert/strict";
import catalogue from "../data/brands.json";
import {
  connect,
  enqueue,
  identities,
  nextWave,
  nextWake,
} from "../scripts/collector/store";
// Operates only on existing real records and rolls back the complete transaction.
test(
  "collector role cannot delete or publish, approved fields are staged",
  { skip: process.env.COLLECTOR_DB_TEST !== "1" },
  async () => {
    const c = await connect();
    try {
      await c.query("begin");
      const rows = await identities(c);
      assert.ok(rows.length > 0);
      const grants = (
        await c.query(
          "select has_table_privilege(current_user,'public.brands','delete') del,has_column_privilege(current_user,'public.brands','status','update') pub",
        )
      ).rows[0];
      assert.deepEqual(grants, { del: false, pub: false });
      const b = (
        await c.query(
          "select slug,profile,revision from public.brands where status='published' order by slug limit 1",
        )
      ).rows[0];
      assert.ok(b);
      const source = b.profile.sources[0];
      const proposal = {
        name: b.profile.name,
        website: b.profile.website,
        description: source.label,
      };
      const r = (
        await c.query("select private.collector_save($1,$2,$3,false) r", [
          b.slug,
          proposal,
          source.url,
        ])
      ).rows[0].r;
      assert.equal(r.action, "matched");
      assert.equal(r.fields.description, "staged");
      const current = (
        await c.query(
          "select profile,revision,status from public.brands where slug=$1",
          [b.slug],
        )
      ).rows[0];
      assert.deepEqual(current.profile, b.profile);
      assert.equal(current.revision, b.revision);
      assert.equal(current.status, "published");
      const tea = catalogue.find((x) => x.slug === "tea-time")!;
      const model = tea.models.find((m) => "minInvestment" in m)!;
      const terms = await c.query(
        "select private.collector_model_fields($1,$2,$3) fields",
        [tea.slug, JSON.stringify([model]), model.source],
      );
      assert.equal(
        terms.rows[0].fields["models." + model.name + ".minInvestment"],
        "corroborated",
      );
      const city = await c.query(
        "select private.collector_location($1,'locations',$2) disposition",
        [tea.slug, tea.locations[0]],
      );
      assert.equal(city.rows[0].disposition, "corroborated");
      const csb = catalogue.find((x) => x.slug === "chai-sutta-bar")!;
      const territory = await c.query(
        "select private.collector_location($1,'territories',$2) disposition",
        [csb.slug, csb.territories[0]],
      );
      assert.equal(territory.rows[0].disposition, "corroborated");
    } finally {
      await c.query("rollback");
      await c.end();
    }
  },
);

test(
  "bulk draft review requires a signed-in admin, checks revisions atomically and preserves publication",
  { skip: process.env.COLLECTOR_DB_TEST !== "1" },
  async () => {
    const db = await connect();
    try {
      await db.query("begin");
      await db.query("reset role");
      const admin = (
        await db.query("select user_id from public.directory_admins limit 1")
      ).rows[0];
      assert.ok(admin, "Local admin required for the rollback-only auth test");
      await db.query("set local role authenticated");
      await db.query("savepoint unauthorized");
      await assert.rejects(
        db.query("select public.collector_review_queue(null,'',1)"),
        /Admin access required/,
      );
      await db.query("rollback to unauthorized");
      await db.query("select set_config('request.jwt.claim.sub',$1,true)", [
        admin.user_id,
      ]);
      const rows = (
        await db.query(
          "select public.collector_review_queue('ready_for_admin_review','',2) item",
        )
      ).rows.map((x) => x.item);
      assert.equal(rows.length, 2);
      const refs = rows.map(({ slug, revision }) => ({ slug, revision }));
      const submit = (items: typeof refs) =>
        db.query(
          "select public.collector_review_batch($1,'checked','Reviewed first-party programme and source packet') n",
          [JSON.stringify(items)],
        );
      await db.query("savepoint stale");
      await assert.rejects(
        submit([refs[0], { ...refs[1], revision: -1 }]),
        /changed or missing/,
      );
      await db.query("rollback to stale");
      assert.equal((await submit(refs)).rows[0].n, 2);
      const edited = (
        await db.query(
          "select status,reviewed from public.brands where slug=any($1)",
          [refs.map((r) => r.slug)],
        )
      ).rows;
      assert.ok(edited.every((r) => r.status === "draft" && r.reviewed));
    } finally {
      await db.query("rollback");
      await db.end();
    }
  },
);

test(
  "a resumed queue honors its paid request budget, discovery stage and delayed retries",
  { skip: process.env.COLLECTOR_DB_TEST !== "1" },
  async () => {
    const db = await connect();
    try {
      await db.query("begin");
      const { id } = (
        await db.query(
          "insert into private.collection_runs(mode,options,search_budget) values('collect','{}',1) returning id",
        )
      ).rows[0];
      await enqueue(db, id, [
        { kind: "search", query: "franchise Kerala India" },
        { kind: "search", query: "franchise Gujarat India" },
        {
          kind: "official",
          lead: {
            name: "Mr. Goli Soda",
            url: "https://mrgolisoda.com/franchise",
            source: "https://mrgolisoda.com/franchise",
          },
        },
      ]);
      const first = await nextWave(db, id, 12);
      assert.equal(first.length, 1);
      assert.equal(first[0].payload.kind, "search");
      await db.query(
        "update private.collection_runs set search_requests=1 where id=$1",
        [id],
      );
      const free = await nextWave(db, id, 12);
      assert.deepEqual(
        free.map((x) => x.payload.kind),
        ["official"],
      );
      await db.query(
        "update private.collection_tasks set available_at=now()+interval '10 seconds' where run_id=$1 and key=$2",
        [id, free[0].key],
      );
      assert.equal((await nextWave(db, id, 12)).length, 0);
      assert.ok(Number(await nextWake(db, id)) > 0);
      await db.query(
        "update private.collection_runs set search_budget=2 where id=$1",
        [id],
      );
      assert.deepEqual(
        (await nextWave(db, id, 12)).map((x) => x.payload.kind),
        ["search"],
      );
    } finally {
      await db.query("rollback");
      await db.end();
    }
  },
);
