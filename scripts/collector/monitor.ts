import { parseArgs } from "node:util";
import { connect } from "./store";
import { workerStatus } from "./health";
import { policySummary } from "./policy";

/**
 * One command that answers "is the collector healthy and is it still gaining ground".
 * It exits non-zero when a worker's heartbeat is stale, when it is failing repeatedly,
 * or when nothing has been published within the staleness window, so a supervisor,
 * a cron check or a person can rely on the exit code alone.
 */
const { values: a } = parseArgs({
  options: {
    "stale-minutes": { type: "string" },
    "progress-hours": { type: "string" },
    target: { type: "string" },
    json: { type: "boolean" },
  },
});

const staleMinutes = Number(a["stale-minutes"] ?? 45);
const progressHours = Number(a["progress-hours"] ?? 24);
const target = Number(a.target ?? process.env.COLLECTOR_TARGET ?? 4000);

async function main() {
  const db = await connect();
  try {
    const counts = (
      await db.query(`select count(*) filter(where status='published' and (reviewed or confirmation is not null))::int verified_published,
        count(*) filter(where status='draft')::int drafts,
        count(*) filter(where status='published' and updated_at > now() - ($1 || ' hours')::interval)::int published_recently
        from public.brands`, [String(progressHours)])
    ).rows[0];
    const queue = (
      await db.query(`select count(*) filter(where readiness='ready_for_admin_review')::int ready,
        count(*) filter(where readiness='check_model')::int need_model,
        count(*) filter(where readiness='check_programme_evidence')::int need_evidence,
        count(*) filter(where readiness='resolve_conflict')::int need_conflict
        from private.collection_draft_readiness`)
    ).rows[0];
    const leads = (
      await db.query(`select count(*) filter(where checked_at is null)::int unchecked,
        count(*) filter(where verification='official_evidence')::int evidenced,count(*)::int total
        from private.collection_leads`)
    ).rows[0];
    const tasks = (
      await db.query(`select count(*) filter(where status='pending')::int pending,
        count(*) filter(where status='blocked')::int blocked,count(*) filter(where status='failed')::int failed
        from private.collection_tasks`)
    ).rows[0];
    const workers = await workerStatus(db);
    const policies = await policySummary(db);

    const problems: string[] = [];
    if (!workers.length) problems.push("No worker has reported in");
    for (const worker of workers) {
      if (worker.phase === "stopped") continue;
      if (worker.age_seconds > staleMinutes * 60)
        problems.push(`${worker.worker} last reported ${Math.round(worker.age_seconds / 60)} minutes ago`);
      if (worker.consecutive_failures >= 3)
        problems.push(`${worker.worker} has failed ${worker.consecutive_failures} cycles: ${worker.last_error ?? "unknown"}`);
    }
    const running = workers.some((w) => w.phase !== "stopped");
    if (running && counts.verified_published < target && counts.published_recently === 0)
      problems.push(`No brand published in the last ${progressHours} hours`);

    const report = {
      event: "monitor",
      healthy: problems.length === 0,
      problems,
      target,
      remaining: Math.max(0, target - counts.verified_published),
      brands: counts,
      review_queue: queue,
      leads,
      tasks,
      source_policies: policies,
      workers,
    };
    console.log(JSON.stringify(report, null, a.json ? 0 : 1));
    if (problems.length) process.exitCode = 1;
  } finally {
    await db.end();
  }
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 2;
});
