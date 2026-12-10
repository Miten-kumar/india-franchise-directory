import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import path from "node:path";
import { heartbeat, workerName } from "./health";
import { envInt } from "./http";
import { connect } from "./store";

/**
 * The unattended loop: discover and verify, review what became ready, publish what
 * passed review, then rest. Each stage runs as its own process so a crash in one
 * stage cannot take down the loop, and every stage reports to the health table.
 */
const log = (event: string, details: object = {}) =>
  console.log(JSON.stringify({ event, worker: workerName(), at: new Date().toISOString(), ...details }));

const { values: a } = parseArgs({
  options: {
    target: { type: "string" },
    "collect-seconds": { type: "string" },
    "review-limit": { type: "string" },
    sources: { type: "string" },
    once: { type: "boolean" },
    "no-publish": { type: "boolean" },
    "enrich-only": { type: "boolean" },
  },
});

const target = Number(a.target ?? process.env.COLLECTOR_TARGET ?? 4000);
if (!Number.isSafeInteger(target) || target < 1) throw Error("Invalid --target");
const collectSeconds = Number(a["collect-seconds"] ?? process.env.COLLECTOR_COLLECT_SECONDS ?? 1800);
if (!Number.isSafeInteger(collectSeconds) || collectSeconds < 30 || collectSeconds > 86400)
  throw Error("Invalid --collect-seconds");
const reviewLimit = Number(a["review-limit"] ?? process.env.COLLECTOR_REVIEW_LIMIT ?? 50);
if (!Number.isSafeInteger(reviewLimit) || reviewLimit < 1 || reviewLimit > 200)
  throw Error("Invalid --review-limit");
const sources = a.sources ?? process.env.COLLECTOR_SOURCES ?? "";
// Hold the loop in phase one even after the backlog clears, for a run that is only
// meant to deepen what the catalogue already holds.
const enrichOnly =
  a["enrich-only"] ?? (process.env.COLLECTOR_ENRICH_ONLY ?? "").toLowerCase() === "on";
// Admits drafts whose franchise programme rests on a recorded individual document
// check. They are published with an unverified standing, never as verified, so the
// live programme gate for verification is untouched. Off unless the operator asks.
const acceptDocumentCheck =
  (process.env.COLLECTOR_ACCEPT_DOCUMENT_CHECK ?? "").toLowerCase() === "on";

let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    stopping = true;
    log("shutdown_requested", { signal });
  });

type StageResult = { code: number; events: Record<string, unknown>[] };

// consecutive_failures alone cannot see a stage that fails every other cycle: the good
// cycle resets the counter, so a collector losing half its discovery passes reported
// itself healthy. The loop keeps its own tally per stage and publishes it with the
// heartbeat, so monitoring reads a rate rather than a streak.
const attempts: Record<string, { ran: number; failed: number }> = {};
function record(stage: string, ok: boolean) {
  const tally = (attempts[stage] ??= { ran: 0, failed: 0 });
  tally.ran += 1;
  if (!ok) tally.failed += 1;
  return tally;
}

function stage(script: string, args: string[], timeoutSeconds: number) {
  return new Promise<StageResult>((resolve) => {
    const child = spawn(
      process.execPath,
      [
        "--use-system-ca",
        "--env-file-if-exists=.env.local",
        "--import",
        "tsx",
        path.join("scripts", "collector", script),
        ...args,
      ],
      { cwd: process.cwd(), env: process.env, stdio: ["ignore", "pipe", "pipe"] },
    );
    const events: Record<string, unknown>[] = [];
    let buffer = "";
    const kill = setTimeout(() => {
      log("stage_timeout", { script, seconds: timeoutSeconds });
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 30_000).unref();
    }, timeoutSeconds * 1000);
    child.stdout.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        process.stdout.write(line + "\n");
        try {
          events.push(JSON.parse(line));
        } catch {
          // A stage may print plain text; only structured events are inspected.
        }
      }
    });
    child.stderr.on("data", (chunk: Buffer) => process.stderr.write(chunk));
    const finish = (code: number) => {
      clearTimeout(kill);
      resolve({ code, events });
    };
    child.on("error", (error) => {
      log("stage_error", { script, error: error.message });
      finish(1);
    });
    child.on("close", (code) => finish(code ?? 1));
  });
}

async function verifiedPublished() {
  const db = await connect();
  try {
    const { rows } = await db.query<{ n: number }>(
      "select count(*) filter(where status='published' and (reviewed or confirmation is not null))::int n from public.brands",
    );
    return rows[0].n;
  } finally {
    await db.end();
  }
}

/**
 * How many catalogue brands still have something worth trying on their own site, for
 * the commercial detail a visitor actually asks for: what it costs, what the fee and
 * royalty are, how much space and staff it needs, and where it already trades.
 *
 * While this is above zero the loop enriches what the catalogue already holds and does
 * not go looking for new brands. A directory of 4,000 names with no investment figure
 * answers nobody's question, and the comparison and filter features have nothing to
 * work on. Depth first, then breadth.
 *
 * The gate is "settled", not "read": a site that robots or its own terms exclude, and a
 * site that has exhausted its retries, is finished with rather than retried forever.
 * Otherwise a handful of brands no permitted source can answer would hold the loop in
 * phase one and phase two would never begin. `unread` reports how many of those never
 * yielded a reading, which is the honest figure to watch.
 */
async function enrichmentBacklog() {
  const db = await connect();
  try {
    const { rows } = await db.query<
      { pending: number; unread: number; incomplete: number; total: number }
    >(
      `select count(*) filter (where not site_settled)::int pending,
         count(*) filter (where not site_checked)::int unread,
         count(*) filter (where not has_investment)::int incomplete,
         count(*)::int total
       from private.collection_catalogue_answers`,
    );
    return rows[0];
  } finally {
    await db.end();
  }
}

async function report(
  phase: Parameters<typeof heartbeat>[1],
  details: Record<string, unknown>,
  failure?: { error?: string; reset?: boolean },
) {
  let db: Awaited<ReturnType<typeof connect>> | undefined;
  try {
    db = await connect();
    await heartbeat(db, phase, details, failure);
  } catch {
    // Health reporting never stops the loop.
  } finally {
    await db?.end().catch(() => {});
  }
}

async function cycle(count: number) {
  const published = await verifiedPublished();
  if (published >= target) {
    log("publication_target_met", { target, verified_published: published });
    await report("stopped", { cycle: count, verified_published: published, reason: "target met" });
    return { done: true, published };
  }
  // Phase one fills in the catalogue the site already shows. Phase two looks for
  // brands it does not hold yet, and only starts once phase one has nothing left.
  const backlog = await enrichmentBacklog();
  const phase = enrichOnly || backlog.pending > 0 ? "enrich" : "discover";
  log("phase", {
    phase,
    brands_unsettled: backlog.pending,
    brands_never_checked: backlog.unread,
    brands_without_investment: backlog.incomplete,
    catalogue: backlog.total,
  });
  await report("collecting", {
    cycle: count,
    phase,
    verified_published: published,
    target,
    brands_unsettled: backlog.pending,
    brands_never_checked: backlog.unread,
    brands_without_investment: backlog.incomplete,
  });
  if (phase === "discover" && !enrichOnly && backlog.pending === 0 && count > 1)
    log("enrichment_phase_complete", {
      catalogue: backlog.total,
      never_read: backlog.unread,
      still_without_investment: backlog.incomplete,
    });

  const collect = await stage(
    "cli.ts",
    phase === "enrich"
      ? [
          // The worker, not a plain enrich pass, because a bounded cycle leaves its
          // queue paused and only the worker picks that queue up again. Otherwise every
          // cycle would re-queue the whole backlog and work through the same first few.
          "worker",
          "--once",
          // "incomplete" seeds only the brands whose own site has never been read,
          // so the backlog drains instead of restarting from the top each cycle.
          // Earlier attempts that robots or terms once blocked are retried, because
          // the seed is keyed on the result, not on whether a task was queued before.
          "--source",
          "incomplete,alternatives",
          "--target",
          String(target),
          "--recheck",
          "--max-seconds",
          String(collectSeconds),
        ]
      : [
          "worker",
          "--once",
          "--target",
          String(target),
          // Retry the brands an earlier pass never managed to read: a robots file that
          // could not be fetched, a transport error, a page over the size limit. A
          // host that refused collection is still never revisited.
          "--recheck",
          "--max-seconds",
          String(collectSeconds),
          ...(sources ? ["--source", sources] : []),
        ],
    collectSeconds + 600,
  );
  log("collect_stage", { phase, code: collect.code });
  if (stopping) return { done: false, published };

  await report("reviewing", { cycle: count, verified_published: published, target });
  const review = await stage(
    "auto-review.ts",
    [
      "--limit",
      String(reviewLimit),
      "--checkpoint",
      ...(acceptDocumentCheck ? ["--accept-document-check"] : []),
    ],
    3600,
  );
  const complete = review.events.findLast((e) => e.event === "auto_review_complete");
  const manifest = typeof complete?.manifest === "string" ? complete.manifest : undefined;
  log("review_stage", {
    code: review.code,
    approved: complete?.approved ?? 0,
    held: complete?.held ?? 0,
    manifest,
  });
  if (stopping) return { done: false, published };

  let publishedNow = 0;
  let publishCode = 0;
  // A stage that never ran is not a stage that succeeded. The two were reported the
  // same way, which made a cycle that published nothing look like a clean publication.
  let publishStatus: "ran" | "skipped_no_approvals" | "skipped_review_failed" | "skipped_by_request" =
    a["no-publish"] ? "skipped_by_request" : review.code !== 0 ? "skipped_review_failed" : "skipped_no_approvals";
  if (manifest && review.code === 0 && !a["no-publish"]) {
    publishStatus = "ran";
    await report("publishing", { cycle: count, manifest, target });
    const publish = await stage("publish.ts", ["--input", manifest, "--apply"], 3600);
    publishCode = publish.code;
    const batch = publish.events.findLast((e) => e.event === "publication_batch");
    publishedNow = Number(batch?.published ?? 0);
    log("publish_stage", { code: publish.code, published: publishedNow, held: (batch?.held as unknown[] | undefined)?.length ?? 0 });
  }

  const total = await verifiedPublished();
  record("collect", collect.code === 0);
  record("review", review.code === 0);
  if (publishStatus === "ran") record("publication", publishCode === 0);
  const stageFailure = [
    ["collect", collect.code],
    ["review", review.code],
    ...(publishStatus === "ran" ? [["publication", publishCode] as const] : []),
  ].filter(([, code]) => code !== 0).map(([name, code]) => `${name} exited with code ${code}`).join(", ");
  await report(
    stageFailure ? "recovering" : "idle",
    {
      cycle: count,
      verified_published: total,
      target,
      remaining: Math.max(0, target - total),
      published_this_cycle: publishedNow,
      collect: { status: "ran", code: collect.code },
      review: {
        status: "ran",
        code: review.code,
        approved: Number(complete?.approved ?? 0),
        held: Number(complete?.held ?? 0),
      },
      publish: {
        status: publishStatus,
        code: publishStatus === "ran" ? publishCode : null,
        published: publishedNow,
      },
      accept_document_check: acceptDocumentCheck,
      stage_attempts: attempts,
    },
    stageFailure ? { error: stageFailure } : { reset: true },
  );
  return { done: total >= target, published: total };
}

async function main() {
  const interval = envInt("COLLECTOR_INTERVAL_SECONDS", 900, 30, 604800);
  log("pipeline_started", { target, collectSeconds, reviewLimit, interval, sources: sources || "default" });
  await report("starting", { target });
  let count = 0;
  let backoff = 30;
  while (!stopping) {
    count++;
    try {
      const { done } = await cycle(count);
      if (done || a.once) break;
      backoff = 30;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log("cycle_failed", { cycle: count, error: message, retry_seconds: backoff });
      await report("recovering", { cycle: count }, { error: message });
      for (let i = 0; i < backoff && !stopping; i++) await sleep(1000);
      backoff = Math.min(1800, backoff * 2);
      continue;
    }
    for (let i = 0; i < interval && !stopping; i++) await sleep(1000);
  }
  await report("stopped", { cycle: count });
  log("pipeline_stopped", { cycles: count });
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
