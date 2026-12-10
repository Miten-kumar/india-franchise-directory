import { parseArgs } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import type pg from "pg";
import cityIndex from "../../data/geography/india-cities.json";
import { categories, states } from "../../lib/catalog";
import {
  connect,
  dbSeeds,
  alternativeProgrammeSeeds,
  attachProgrammeIdentities,
  probeSeeds,
  uncheckedProgrammeSeeds,
  enqueue,
  hash,
  identities,
  leadKey,
  record,
  recordDraftChecks,
  programmeHistory,
  taskKey,
  nextWave,
  nextWake,
  type DraftCheck,
} from "./store";
import { match } from "./identity";
import { freshProgrammes, programmeKey, programmes } from "./programmes";
import { perform, seeds, sourceNames } from "./sources";
import {
  envInt,
  Stop,
  Temporary,
  refreshPolicies,
  reviewedTerms,
  policyEntries,
  publicUrl,
  hostKey,
} from "./http";
import { readFile } from "node:fs/promises";
import {
  automatedTermsEnabled,
  flushPolicies,
  loadPolicies,
  policySummary,
  startScreening,
} from "./policy";
import { heartbeat } from "./health";
import type { Category, Identity, Result, Task } from "./types";
const log = (event: string, details: object = {}) =>
  console.log(JSON.stringify({ event, ...details }));
const { values: a, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    source: { type: "string" },
    input: { type: "string" },
    target: { type: "string" },
    "queue-only": { type: "boolean" },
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
    recheck: { type: "boolean" },
    once: { type: "boolean" },
  },
});
const command = positionals[0] ?? "collect";
const targetSources = ["alternatives", "unchecked", "probe", "directory", "labs", "association", "nsi", "wikidata", "wikipedia", "official", "operators", "regional"];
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
if (a.once && command !== "worker") throw Error("Use --once with worker");
if (a.input && !["collect", "verify", "enrich", "dry-run"].includes(command))
  throw Error("Use --input with collect, verify, enrich or dry-run");
const queueOnly = a["queue-only"] ?? false;
if (queueOnly && (command !== "collect" || !a.input || a.source))
  throw Error("Use --queue-only with collect and an explicit --input batch");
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
const target = a.target ? budget(a.target, 0) : undefined;
// The worker loops towards the target itself. A single collect or enrich pass accepts
// the same target so an external supervisor can drive one bounded cycle at a time and
// keep the deduplication the target implies: a brand or programme already attempted in
// an earlier run is not queued again, which is what lets a catalogue-wide enrichment
// pass drain instead of restarting from the beginning every cycle.
if (a.target && (!target || !["worker", "collect", "enrich"].includes(command)))
  throw Error("Use a positive --target only with worker, collect or enrich");
const seconds = budget(
  a["max-seconds"] ?? process.env.COLLECTOR_MAX_SECONDS,
  0,
);
const concurrency = envInt("COLLECTOR_CONCURRENCY", 3, 1, 48),
  maxAttempts = envInt("COLLECTOR_ATTEMPTS", 3, 1, 10);
let stopping = false;
for (const sig of ["SIGTERM", "SIGINT"])
  process.on(sig, () => {
    stopping = true;
  });
const searchEnabled =
  !!process.env.BRAVE_SEARCH_API_KEY &&
  process.env.COLLECTOR_SEARCH_STORAGE === "allowed";

function draftCheck(
  job: { key: string; payload: Task; attempts: number },
  outcome: { result?: Result; error?: Error; hold?: Date },
  identities: Identity[],
): DraftCheck | undefined {
  const { key, payload: task, attempts } = job;
  const { error, result, hold } = outcome;
  const lead = task.lead;
  if (
    hold || !task.existingDraft || task.kind !== "official" || !lead?.slug ||
    result?.evidence || result?.leads?.length || result?.tasks?.length ||
    (error instanceof Temporary && error.delay > 0)
  ) return;

  const terminal = !error || error instanceof Stop;
  if (terminal && match(lead, identities).slug !== lead.slug) return;
  const reason = error?.message ?? result?.reason ?? "Missing first-party Indian franchise evidence";
  const status = !error ? "done" : error instanceof Stop ? "blocked" : attempts + 1 >= maxAttempts ? "failed" : "pending";
  const retry = error ? 1000 * 2 ** attempts : 0;
  const events: DraftCheck["events"] = [];
  if (error) {
    events.push({ event: "source_failure", details: { kind: task.kind, url: task.url ?? lead.url, error: reason, status } });
  }
  if (terminal) {
    events.push({ event: "unverified", details: { name: lead.name, url: lead.url, slug: lead.slug, reason, matches: [] } });
  }
  return { key, lead: terminal ? lead : undefined, status, error: error?.message, retry, reason, events };
}

async function catalogueCounts(db: pg.Client) {
  return (
    await db.query(
      `select count(*)::int total_database_count,count(*) filter(where status='draft')::int drafts,
        count(*) filter(where status='published')::int published,
        count(*) filter(where status='published' and (reviewed or confirmation is not null))::int verified_published
        from public.brands`,
    )
  ).rows[0];
}

async function summary(db: pg.Client, id?: string) {
  const counts = await catalogueCounts(db);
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
      source_policies: await policySummary(db),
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
// The lock keeps two collectors off one queue, and that guard stays. What it must not
// do is refuse a cycle because the previous one has only just ended: the pooler holds a
// session, and with it this advisory lock, for a moment after the process that opened it
// is gone. Believing the first refusal cost the supervised pipeline half its discovery
// passes -- six of twelve cycles died on "Another collector is active" while the only
// holder was the cycle that had just finished. A refusal is now re-tested for a minute
// before it is taken as a running collector.
async function claim(db: pg.Client, lockKey: number) {
  for (let attempt = 0; ; attempt++) {
    const held = (await db.query("select pg_try_advisory_lock(731905,$1) ok", [lockKey]))
      .rows[0].ok;
    if (held) return;
    if (attempt >= 11) throw Error("Another collector is active");
    log("waiting_for_lock", { attempt: attempt + 1, lock: lockKey });
    await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
}

async function execute(db: pg.Client) {
  const lockKey = queueOnly ? 774 : 772;
  await claim(db, lockKey);
  refreshPolicies();
  // Terms cleared by an earlier screening run are reused; new ones are screened and
  // filed as the run meets them, so no source waits on a person to read its terms.
  const screening = startScreening();
  const cleared = await loadPolicies(db);
  log("source_policies", {
    automated_screening: screening,
    cleared_hosts: cleared,
    enabled_by_configuration: automatedTermsEnabled(),
  });
  let outer = false;
  try {
    await db.query("begin");
    outer = true;
    const input = a.input && await readFile(a.input, "utf8");
    const inputTasks = input ? programmes(JSON.parse(input)) : [];
    let mode = dry || command === "worker" ? "collect" : command,
      id: string;
    let filters = {
      sources: a.source?.split(",") ?? (a.input ? [] : target ? [
        ...targetSources,
        ...(searchEnabled && searchBudget > 0 ? ["search"] : []),
      ] : [
        ...sourceNames.filter(
          (s) =>
            s !== "drafts" &&
            // "catalog" already covers every brand, so the narrower depth-first seed
            // would only repeat it.
            s !== "incomplete" &&
            s !== "alternatives" &&
            s !== "unchecked" &&
            (s !== "search" || (searchEnabled && searchBudget > 0)),
        ),
      ]),
      input: input ? hash(input) : undefined,
      publicationTarget: target ? true : undefined,
      state: a.state,
      city: a.city,
      terms: a.term,
      cities: a.cities,
      category: a.category as Category | undefined,
      recheck: a.recheck,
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
    if (filters.sources.some((s) => ["alternatives", "unchecked", "probe"].includes(s)) && !["collect", "enrich", "verify", "resume"].includes(mode))
      throw Error("Use sources alternatives, unchecked or probe with collect, enrich or verify");
    const pending =
      command === "resume" || command === "worker"
        ? (
            await db.query(
              `select r.* from private.collection_runs r where
 ($1::uuid is null or r.id=$1)
 and r.mode in ('collect','discover','enrich','verify','deduplicate')
 and ($3::jsonb is null or (r.mode='collect' and r.options=$3) or ($4 and
  r.mode in ('collect','enrich','verify') and (r.options?'input' or r.options @> '{"publicationTarget":true}'::jsonb
   or r.options->'sources' ?| array['alternatives','unchecked'])))
 and (r.status in ('paused','running') or ($2 and r.status='partial'))
 and (not $5 or r.options->'sources' ? 'incomplete')
 and (not $4 or exists (select 1 from private.collection_tasks t where t.run_id=r.id
  and t.status='pending' and t.available_at<=clock_timestamp()
  and (t.payload->>'kind'<>'search' or r.search_requests<r.search_budget)))
 order by case when $4 then r.started_at end, r.started_at desc limit 1`,
              [
                a.run ?? null,
                a.retry ?? false,
                command === "worker" ? filters : null,
                Boolean(target),
                // A depth-first pass resumes only its own queue. Without this it would
                // pick up the oldest discovery run instead, and breadth would quietly
                // come first again.
                filters.sources.includes("incomplete"),
              ],
            )
          ).rows[0]
        : null;
    if (command === "resume" && !pending)
      throw Error("No resumable run (use --retry for exhausted failures)");
    const incrementalSources = ["alternatives", "unchecked", "probe"];
    const needsHistory = (selection: typeof filters) =>
      target || selection.input || selection.sources.some((s) => incrementalSources.includes(s));
    let history: Awaited<ReturnType<typeof programmeHistory>> | undefined;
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
      if (needsHistory(filters)) {
        await db.query("select pg_advisory_xact_lock(731905,775)");
        history = await programmeHistory(db, filters.recheck);
      }
      const alternatives = filters.sources.includes("alternatives")
        ? await alternativeProgrammeSeeds(db, filters.category)
        : [];
      const unchecked = filters.sources.includes("unchecked")
        ? await uncheckedProgrammeSeeds(db, filters.category)
        : [];
      const probes = filters.sources.includes("probe")
        ? await probeSeeds(db, filters.category)
        : [];
      const importedProgrammes = await attachProgrammeIdentities(db, inputTasks);
      const candidates = [...alternatives, ...importedProgrammes, ...unchecked, ...probes];
      const programmes = history ? freshProgrammes(candidates, history.attempted, history.restrictedHosts) : [];
      const discovery = ["collect", "discover"].includes(mode)
        ? seeds(filters.sources, filters.state, filters.category, filters.city, filters.terms).map((t) =>
            mode === "discover" && t.kind === "official" ? { ...t, kind: "match" as const } : t,
          )
        : ["verify", "enrich"].includes(mode)
          ? seeds(filters.sources.filter((s) => ["official", "operators", "regional"].includes(s)), filters.state, filters.category)
          : [];
      const fromDB = await dbSeeds(db, mode, filters.sources, filters.category);
      const discoveryTasks = target && history
        ? freshProgrammes(discovery, history.attempted, history.restrictedHosts)
        : discovery;
      const allTasks = [...programmes, ...discoveryTasks, ...fromDB];
      const scheduled = history?.scheduled;
      // The depth-first seed selects brands by result — those whose own site has never
      // been read successfully — so a task that an earlier run queued and that robots or
      // terms then blocked has to be retried. Skipping it as "already scheduled" would
      // leave that brand permanently thin.
      const depthFirst = filters.sources.includes("incomplete") &&
        !filters.sources.includes("catalog");
      // A task already queued is not queued again, except on a recheck pass, where a
      // task that failed without the site refusing it is re-opened: the queue records
      // that it was tried, not that the page was read.
      const reopened = history?.retryable ?? new Set<string>();
      const pending = (task: Task) =>
        !scheduled!.has(taskKey(task)) || reopened.has(taskKey(task));
      const tasks = target && scheduled
        ? [
            ...[...programmes, ...discoveryTasks].filter(pending),
            ...(depthFirst ? fromDB : fromDB.filter(pending)),
          ]
        : allTasks;
      if (!tasks.length && (queueOnly || (target && !filters.cities))) {
        log("awaiting_new_evidence", { target, ...await catalogueCounts(db) });
        return;
      }
      id = (
        await db.query(
          "insert into private.collection_runs(mode,options,search_budget) values($1,$2,$3) returning id",
          [mode, filters, dry ? 0 : searchBudget],
        )
      ).rows[0].id;
      await enqueue(db, id, tasks);
      if (history) {
        log("fresh_programmes", {
          run: id,
          candidates: candidates.length,
          queued: tasks.length,
          searched: [...new Set(inputTasks.flatMap((task) => task.searched ?? []))].sort(),
        });
      }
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
    if (queueOnly) await db.query("update private.collection_runs set status='paused' where id=$1", [id]);
    if (!dry) {
      await db.query("commit");
      outer = false;
    }
    if (queueOnly) {
      await summary(db, id);
      return;
    }
    log("started", { run: id, mode, sources: filters.sources, dry_run: dry });
    if (!history && needsHistory(filters)) history = await programmeHistory(db, filters.recheck);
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
        await flushPolicies(db);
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
      const hosts = jobs.map(({ payload: t }) => {
        if (t.kind === "match") return undefined;
        const url = t.url ?? t.lead?.url ?? (
          t.kind === "search" ? "https://api.search.brave.com" :
          t.kind === "wikidata" ? "https://query.wikidata.org" : undefined
        );
        return url && hostKey(url);
      });
      const holds = new Map<string, Date>();
      const domains = [...new Set(hosts.filter((host) => host !== undefined))];
      if (domains.length) {
        const { rows } = await db.query<{ host: string; until_time: Date }>(
          "select host,until_time from private.collection_backoff where host=any($1::text[]) and until_time>clock_timestamp()",
          [domains],
        );
        for (const { host, until_time } of rows) holds.set(host, until_time);
      }
      const results = await Promise.all(
        jobs.map(async (j, index) => {
          const t: Task = j.payload;
          const host = hosts[index];
          const hold = host && holds.get(host);
          if (hold) return { hold };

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
      const batch = new Map<string, DraftCheck>();
      const recordedLeads = new Set<string>();
      if (!dry) {
        for (const [index, job] of jobs.entries()) {
          const check = draftCheck(job, results[index], rows);
          if (!check) continue;
          const identity = check.lead && leadKey(check.lead);
          if (identity && recordedLeads.has(identity)) continue;
          if (identity) recordedLeads.add(identity);
          batch.set(check.key, check);
        }
      }
      await recordDraftChecks(db, id, [...batch.values()]);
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
        const recorded = batch.get(key);
        if (recorded) {
          recorded.events.forEach(({ event, details }) => log(event, details));
          continue;
        }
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
              // Keep the identity snapshot current while the publisher stages and publishes approved profiles.
              await db.query("select pg_advisory_xact_lock(731905,773)");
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
            const freshChildren = history
              ? freshProgrammes(saved.children, history.attempted, history.restrictedHosts)
              : saved.children;
            const children = target && history
              ? freshChildren.filter((task) => !history.scheduled.has(taskKey(task)))
              : freshChildren;
            await enqueue(db, id, children);
            if (target && history) {
              for (const child of children) {
                history.scheduled.add(taskKey(child));
                const key = child.kind === "official" ? programmeKey(child.url ?? child.lead?.url) : undefined;
                if (key) history.attempted.add(key);
              }
            }
          }
          if (!dry && events.length) {
            await db.query(
              `insert into private.collection_audit(run_id,task_key,event,details)
               select $1,$2,event,details from jsonb_to_recordset($3) as x(event text,details jsonb)`,
              [id, key, JSON.stringify(events)],
            );
          } else if (dry) {
            for (const e of events)
              await db.query(
                "insert into private.collection_audit(id,run_id,task_key,event,details) overriding system value values((select coalesce(min(id),0)-1 from private.collection_audit where id<0),$1,$2,$3,$4)",
                [id, key, e.event, e.details],
              );
          }
          await db.query(
            "update private.collection_tasks set status=$3,attempts=attempts+1,error=$4,available_at=clock_timestamp()+$5*interval '1 millisecond' where run_id=$1 and key=$2",
            [id, key, status, error?.message ?? null, retry],
          );
          await db.query(dry ? "release savepoint collection_item" : "commit");
          for (const e of events) log(e.event, e.details);
          if (events.some((e) => e.event === "created"))
            rows = await identities(db);
        } catch (e) {
          await db.query(
            dry ? "rollback to savepoint collection_item" : "rollback",
          );
          throw e;
        }
      }
      await flushPolicies(db);
    }
    await flushPolicies(db);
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
    await db.query("select pg_advisory_unlock(731905,$1)", [lockKey]);
  }
}
async function runCycle() {
  const db = await connect();
  let connectionError: Error | undefined;
  db.on("error", (error) => { connectionError = error; });
  try {
    if (command === "status") {
      const latest =
        a.run ??
        (
          await db.query(
            "select id from private.collection_runs where mode<>'auto_review' order by started_at desc limit 1",
          )
        ).rows[0]?.id;
      await summary(db, latest);
      return true;
    }
    const counts = target ? await catalogueCounts(db) : undefined;
    if (target && counts && counts.verified_published >= target) {
      log("publication_target_met", { target, ...counts });
      return true;
    }
    await execute(db);
    return false;
  } catch (error) {
    throw connectionError ?? error;
  } finally {
    await db.end();
  }
}

function databaseConnectionLost(error: unknown) {
  if (!(error instanceof Error)) return false;
  const { code = "" } = error as Error & { code?: string };
  return /^(08[A-Z0-9]{3}|57P0[123]|ECONNRESET|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|EPIPE|ETIMEDOUT|EAI_AGAIN)$/.test(code) ||
    /connection terminated|timeout expired|query read timeout/i.test(error.message);
}

// Health is written on its own short-lived connection so a cycle that failed because
// the collector connection dropped can still report why.
async function withHealth(
  phase: Parameters<typeof heartbeat>[1],
  details: Record<string, unknown>,
  failure?: { error?: string; reset?: boolean },
) {
  let db: Awaited<ReturnType<typeof connect>> | undefined;
  try {
    db = await connect();
    await heartbeat(db, phase, details, failure);
  } catch {
    // A worker never stops because it could not record its own health.
  } finally {
    await db?.end().catch(() => {});
  }
}

async function main() {
  if (process.env.COLLECTOR_POLICY_FILE) {
    const policies: typeof reviewedTerms = JSON.parse(
      await readFile(process.env.COLLECTOR_POLICY_FILE, "utf8"),
    );
    for (const [host, policy] of Object.entries(policies)) {
      const origin = publicUrl("https://" + host);
      const key = hostKey(origin.href);
      const entries = policyEntries(policy).map(({ path, sha256 }) => {
        const url = publicUrl(path, origin.href);
        if (!/^[a-f0-9]{64}$/.test(sha256) || hostKey(url.href) !== key)
          throw Error("Invalid source policy");
        return { path: url.pathname + url.search, sha256 };
      });
      if (!entries.length || new Set(entries.map(({ path }) => path)).size !== entries.length)
        throw Error("Invalid source policy");
      reviewedTerms[key] = entries;
    }
  }
  if (command !== "worker" || a.once) {
    await runCycle();
    return;
  }
  const interval = envInt("COLLECTOR_INTERVAL_SECONDS", 3600, 5, 604800);
  let retrySeconds = 5;
  let cycle = 0;
  while (!stopping) {
    let waitSeconds = interval;
    cycle++;
    try {
      await withHealth("collecting", { cycle });
      if (await runCycle()) {
        await withHealth("stopped", { cycle, reason: "target met" });
        return;
      }
      retrySeconds = 5;
      await withHealth("idle", { cycle }, { reset: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await withHealth("recovering", { cycle }, { error: message });
      if (!databaseConnectionLost(error)) throw error;
      waitSeconds = retrySeconds;
      retrySeconds = Math.min(60, retrySeconds * 2);
      log("database_reconnect", { delay_seconds: waitSeconds });
    }
    for (let i = 0; i < waitSeconds && !stopping; i++) await sleep(1000);
  }
  await withHealth("stopped", { cycle });
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
