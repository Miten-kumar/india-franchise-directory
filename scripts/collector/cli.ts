import { parseArgs } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import type pg from "pg";
import cityIndex from "../../data/geography/india-cities.json";
import { categories, states } from "../../lib/catalog";
import {
  connect,
  dbSeeds,
  enqueue,
  identities,
  record,
  nextWave,
  nextWake,
} from "./store";
import { perform, seeds, sourceNames } from "./sources";
import {
  envInt,
  Stop,
  Temporary,
  refreshPolicies,
  reviewedTerms,
  publicUrl,
  hostKey,
} from "./http";
import { readFile } from "node:fs/promises";
import type { Category, Result, Task } from "./types";
const log = (event: string, details: object = {}) =>
  console.log(JSON.stringify({ event, ...details }));
const { values: a, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    source: { type: "string" },
    state: { type: "string" },
    category: { type: "string" },
    city: { type: "string" },
    term: { type: "string", multiple: true },
    cities: { type: "boolean" },
    "max-search-requests": { type: "string" },
    "max-seconds": { type: "string" },
    limit: { type: "string" },
    run: { type: "string" },
    retry: { type: "boolean" },
  },
});
const command = positionals[0] ?? "collect";
if (
  positionals.length > 1 ||
  ![
    "collect",
    "discover",
    "verify",
    "enrich",
    "deduplicate",
    "resume",
    "status",
    "dry-run",
    "worker",
  ].includes(command)
)
  throw Error("Unknown collector command");
const dry = command === "dry-run";
const limit = Number(a.limit ?? (dry ? 10 : Infinity));
if (!(limit === Infinity || (Number.isSafeInteger(limit) && limit > 0)))
  throw Error("--limit must be positive");
function budget(value: string | undefined, fallback: number) {
  const n = Number(value ?? fallback);
  if (!Number.isSafeInteger(n) || n < 0 || n > 2147483647)
    throw Error("Invalid budget");
  return n;
}
const requestedBudget =
  a["max-search-requests"] ?? process.env.COLLECTOR_SEARCH_BUDGET;
const searchBudget = budget(requestedBudget, 0);
const seconds = budget(
  a["max-seconds"] ?? process.env.COLLECTOR_MAX_SECONDS,
  0,
);
const concurrency = envInt("COLLECTOR_CONCURRENCY", 3, 1, 12),
  maxAttempts = envInt("COLLECTOR_ATTEMPTS", 3, 1, 10);
let stopping = false;
for (const sig of ["SIGTERM", "SIGINT"])
  process.on(sig, () => {
    stopping = true;
  });
const searchEnabled =
  !!process.env.BRAVE_SEARCH_API_KEY &&
  process.env.COLLECTOR_SEARCH_STORAGE === "allowed";
async function summary(db: pg.Client, id?: string) {
  const counts = (
    await db.query(
      "select count(*)::int total_database_count,count(*) filter(where status='draft')::int drafts,count(*) filter(where status='published')::int published from public.brands",
    )
  ).rows[0];
  if (command === "status") {
    const leads = (
      await db.query(`select count(*)::int stored_leads,count(distinct lower(trim(name)))::int distinct_name_spellings,
      count(*) filter(where checked_at is null)::int never_officially_checked,count(*) filter(where brand_slug is not null)::int linked_leads
      from private.collection_leads`)
    ).rows[0];
    const grouped = async (query: string) =>
      Object.fromEntries(
        (await db.query(query)).rows.map((r) => [r.label, Number(r.n)]),
      );
    log("portfolio", {
      ...counts,
      ...leads,
      raw_sighting_events: Number(
        (
          await db.query(
            "select count(*) from private.collection_audit where event='discovered'",
          )
        ).rows[0].count,
      ),
      lead_verification: await grouped(
        "select verification label,count(*) n from private.collection_leads group by 1",
      ),
      profile_verification: await grouped(
        "select verification label,count(*) n from private.collection_verification group by 1",
      ),
      draft_readiness: await grouped(
        "select readiness label,count(*) n from private.collection_draft_readiness group by 1",
      ),
      explicit_editor_rejections: Number(
        (
          await db.query(
            "select count(*) from private.collection_draft_readiness where readiness='rejected_by_editor'",
          )
        ).rows[0].count,
      ),
      historical_excluded_intake: Number(
        (await db.query("select count(*) from public.research_candidates"))
          .rows[0].count,
      ),
      checkpoints: await grouped(
        "select status label,count(*) n from private.collection_tasks group by 1",
      ),
    });
  }
  if (!id) {
    log("database", counts);
    return;
  }
  const run = (
    await db.query(
      "select id,status,mode,search_requests,search_budget from private.collection_runs where id=$1",
      [id],
    )
  ).rows[0];
  if (!run) throw Error("Unknown run");
  const tasks = (
    await db.query(
      "select status,count(*)::int from private.collection_tasks where run_id=$1 group by status",
      [id],
    )
  ).rows;
  const events = (
    await db.query(
      "select event,count(*)::int from private.collection_audit where run_id=$1 group by event",
      [id],
    )
  ).rows;
  const observations = (
    await db.query(
      `select count(*) filter(where details->>'inserted'='true')::int new_source_rows,
    count(*) filter(where details->>'inserted'='false')::int repeated_source_rows,
    count(*) filter(where details->>'inserted' is null)::int sightings_without_insert_telemetry
    from private.collection_audit where run_id=$1 and event='discovered'`,
      [id],
    )
  ).rows[0];
  log("summary", { ...counts, run, tasks, events, observations, dry_run: dry });
}
async function execute(db: pg.Client) {
  const lock = (await db.query("select pg_try_advisory_lock(731905,772) ok"))
    .rows[0].ok;
  if (!lock) throw Error("Another collector is active");
  refreshPolicies();
  let outer = false;
  try {
    await db.query("begin");
    outer = true;
    let mode = dry || command === "worker" ? "collect" : command,
      id: string;
    let filters = {
      sources: a.source?.split(",") ?? [
        ...sourceNames.filter(
          (s) => s !== "search" || (searchEnabled && searchBudget > 0),
        ),
      ],
      state: a.state,
      city: a.city,
      terms: a.term,
      cities: a.cities,
      category: a.category as Category | undefined,
    };
    if (
      filters.sources.some((s) => !sourceNames.some((n) => n === s)) ||
      (a.state && !states.some((s) => s === a.state)) ||
      (a.category && !categories.some((s) => s === a.category))
    )
      throw Error("Unknown source, state or category");
    if (
      (a.city || a.cities) &&
      (!filters.sources.includes("search") ||
        (a.city && (!a.state || a.cities)))
    )
      throw Error(
        "City discovery requires search. Use --city with --state, or --cities.",
      );
    if (
      a.term &&
      (!filters.sources.includes("search") ||
        a.term.some((t) => !t.trim() || t.length > 160))
    )
      throw Error("--term requires search and a phrase of 1–160 characters");
    if (filters.sources.includes("search") && !searchEnabled && !dry)
      throw Error("Search requires a Brave key and storage entitlement");
    const pending =
      command === "resume" || command === "worker"
        ? (
            await db.query(
              `select * from private.collection_runs where
 ($1::uuid is null or id=$1) and ($3::jsonb is null or (mode='collect' and options=$3)) and (status in ('paused','running') or ($2 and status='partial')) order by started_at desc limit 1`,
              [
                a.run ?? null,
                a.retry ?? false,
                command === "worker" ? filters : null,
              ],
            )
          ).rows[0]
        : null;
    if (command === "resume" && !pending)
      throw Error("No resumable run (use --retry for exhausted failures)");
    if (pending) {
      id = pending.id;
      mode = pending.mode;
      filters = pending.options;
      if (
        a["max-search-requests"] !== undefined &&
        searchBudget < pending.search_requests
      )
        throw Error("Budget below requests already reserved");
      if (a["max-search-requests"] !== undefined)
        await db.query(
          "update private.collection_runs set search_budget=$2 where id=$1",
          [id, searchBudget],
        );
      if (a.retry)
        await db.query(
          "update private.collection_tasks set status='pending',attempts=0,available_at=now() where run_id=$1 and status='failed'",
          [id],
        );
      await db.query(
        "update private.collection_runs set status='running',finished_at=null where id=$1",
        [id],
      );
    } else {
      id = (
        await db.query(
          "insert into private.collection_runs(mode,options,search_budget) values($1,$2,$3) returning id",
          [mode, filters, dry ? 0 : searchBudget],
        )
      ).rows[0].id;
      const discovery = ["collect", "discover"].includes(mode)
        ? seeds(
            filters.sources,
            filters.state,
            filters.category,
            filters.city,
            filters.terms,
          ).map((t) =>
            mode === "discover" && t.kind === "official"
              ? { ...t, kind: "match" as const }
              : t,
          )
        : ["verify", "enrich"].includes(mode)
          ? seeds(
              filters.sources.filter((s) =>
                ["official", "operators", "regional"].includes(s),
              ),
              filters.state,
              filters.category,
            )
          : [];
      const fromDB = await dbSeeds(db, mode, filters.sources, filters.category);
      await enqueue(db, id, [...discovery, ...fromDB]);
      if (filters.cities && ["collect", "discover"].includes(mode)) {
        for (const [state, cities] of Object.entries(cityIndex)) {
          if (filters.state && filters.state !== state) continue;
          for (let i = 0; i < cities.length; i += 100) {
            await enqueue(
              db,
              id,
              cities
                .slice(i, i + 100)
                .flatMap((city) =>
                  seeds(
                    ["search"],
                    state,
                    filters.category,
                    city,
                    filters.terms,
                  ),
                ),
            );
          }
        }
      }
    }
    if (!dry) {
      await db.query("commit");
      outer = false;
    }
    log("started", { run: id, mode, sources: filters.sources, dry_run: dry });
    let rows = await identities(db),
      processed = 0;
    const searchLookup =
      searchEnabled &&
      !dry &&
      (
        await db.query(
          "select search_budget>0 enabled from private.collection_runs where id=$1",
          [id],
        )
      ).rows[0].enabled;
    const deadline = seconds ? Date.now() + seconds * 1000 : Infinity;
    while (!stopping && processed < limit && Date.now() < deadline) {
      const jobs = await nextWave(
        db,
        id,
        Math.min(limit - processed, concurrency),
      );
      if (!jobs.length) {
        const next = await nextWake(db, id);
        if (
          next != null &&
          Number(next) > 0 &&
          Number(next) <= 30000 &&
          Date.now() + Number(next) < deadline
        ) {
          await sleep(Math.max(10, Math.ceil(Number(next))));
          continue;
        }
        break;
      }
      const results = await Promise.all(
        jobs.map(async (j) => {
          const t: Task = j.payload;
          const raw =
            t.url ??
            t.lead?.url ??
            (t.kind === "search"
              ? "https://api.search.brave.com"
              : t.kind === "wikidata"
                ? "https://query.wikidata.org"
                : undefined);
          if (raw && t.kind !== "match") {
            const host = hostKey(raw);
            const hold = (
              await db.query(
                "select until_time from private.collection_backoff where host=$1 and until_time>clock_timestamp()",
                [host],
              )
            ).rows[0];
            if (hold) return { hold: hold.until_time as Date };
          }

          try {
            if (t.kind === "search") {
              if (!searchEnabled)
                throw new Stop(
                  "Search credentials or storage entitlement unavailable",
                );
              // Reserve before the external request, including retries and process interruptions.
              const reserved = await db.query(
                "update private.collection_runs set search_requests=search_requests+1 where id=$1 and search_requests<search_budget returning id",
                [id],
              );
              if (!reserved.rowCount)
                throw Error("Search budget reservation failed");
            }
            return { result: await perform(j.payload as Task) };
          } catch (error) {
            return {
              error: error instanceof Error ? error : Error(String(error)),
            };
          }
        }),
      );
      for (let i = 0; i < jobs.length; i++) {
        const { key, payload, attempts } = jobs[i],
          { error, result, hold } = results[i];
        if (hold) {
          await db.query(
            "update private.collection_tasks set available_at=$3 where run_id=$1 and key=$2",
            [id, key, hold],
          );
          continue;
        }
        processed++;
        if (!dry) await db.query("begin");
        else await db.query("savepoint collection_item");
        try {
          let status = "done",
            retry = 0;
          let events: { event: string; details: Record<string, unknown> }[] =
            [];
          if (error) {
            const permanent = error instanceof Stop;
            status = permanent
              ? "blocked"
              : attempts + 1 >= maxAttempts
                ? "failed"
                : "pending";
            retry = Math.max(
              error instanceof Temporary ? error.delay : 0,
              1000 * 2 ** attempts,
            );
            if (error instanceof Temporary && error.delay > 0) {
              const raw =
                payload.url ??
                payload.lead?.url ??
                (payload.kind === "search"
                  ? "https://api.search.brave.com"
                  : "https://query.wikidata.org");
              await db.query(
                "insert into private.collection_backoff(host,until_time) values($1,clock_timestamp()+$2*interval '1 millisecond') on conflict(host) do update set until_time=greatest(private.collection_backoff.until_time,excluded.until_time)",
                [hostKey(raw), error.delay],
              );
            }
            events = [
              {
                event: "source_failure",
                details: {
                  kind: payload.kind,
                  url: payload.url ?? payload.lead?.url,
                  error: error.message,
                  status,
                },
              },
            ];
            if (permanent && payload.lead)
              events.push(
                ...(
                  await record(
                    db,
                    payload,
                    { reason: error.message, unavailable: true },
                    mode,
                    rows,
                    filters.category,
                  )
                ).events,
              );
          } else {
            if (result?.evidence && !dry && mode !== "discover") {
              await db.query("select private.collector_lock_identities()");
              rows = await identities(db);
            }
            const saved = await record(
              db,
              payload,
              result as Result,
              mode,
              rows,
              filters.category,
              searchLookup,
            );
            events = saved.events;
            await enqueue(db, id, saved.children);
          }
          for (const e of events) {
            await db.query(
              dry
                ? "insert into private.collection_audit(id,run_id,task_key,event,details) overriding system value values((select coalesce(min(id),0)-1 from private.collection_audit where id<0),$1,$2,$3,$4)"
                : "insert into private.collection_audit(run_id,task_key,event,details) values($1,$2,$3,$4)",
              [id, key, e.event, e.details],
            );
            log(e.event, e.details);
          }
          await db.query(
            "update private.collection_tasks set status=$3,attempts=attempts+1,error=$4,available_at=clock_timestamp()+$5*interval '1 millisecond' where run_id=$1 and key=$2",
            [id, key, status, error?.message ?? null, retry],
          );
          await db.query(dry ? "release savepoint collection_item" : "commit");
          if (events.some((e) => e.event === "created"))
            rows = await identities(db);
        } catch (e) {
          await db.query(
            dry ? "rollback to savepoint collection_item" : "rollback",
          );
          throw e;
        }
      }
    }
    const rest = (
      await db.query(
        `select count(*) filter(where status='pending')::int pending,count(*) filter(where status in ('failed','blocked'))::int failures from private.collection_tasks where run_id=$1`,
        [id],
      )
    ).rows[0];
    const status = rest.pending
      ? "paused"
      : rest.failures
        ? "partial"
        : "complete";
    await db.query(
      "update private.collection_runs set status=$2,finished_at=case when $2='paused' then null else now() end where id=$1",
      [id, status],
    );
    if (rest.pending) log("paused", { pending: rest.pending, resume_run: id });
    await summary(db, id);
  } finally {
    if (outer) await db.query("rollback");
    await db.query("select pg_advisory_unlock(731905,772)");
  }
}
async function main() {
  if (process.env.COLLECTOR_POLICY_FILE) {
    const policies: typeof reviewedTerms = JSON.parse(
      await readFile(process.env.COLLECTOR_POLICY_FILE, "utf8"),
    );
    for (const [host, p] of Object.entries(policies)) {
      const u = publicUrl(p.path, "https://" + host);
      if (
        !/^[a-f0-9]{64}$/.test(p.sha256) ||
        hostKey(u.href) !== hostKey("https://" + host)
      )
        throw Error("Invalid source policy");
      reviewedTerms[hostKey(u.href)] = { ...p, path: u.pathname };
    }
  }
  const db = await connect();
  try {
    if (command === "status") {
      const latest =
        a.run ??
        (
          await db.query(
            "select id from private.collection_runs order by started_at desc limit 1",
          )
        ).rows[0]?.id;
      await summary(db, latest);
      return;
    }
    do {
      await execute(db);
      if (command !== "worker" || stopping) break;
      const interval = envInt("COLLECTOR_INTERVAL_SECONDS", 3600, 5, 604800);
      for (let i = 0; i < interval && !stopping; i++) await sleep(1000);
    } while (!stopping);
  } finally {
    await db.end();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
