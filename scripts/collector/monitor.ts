import { parseArgs } from "node:util";
import { connect } from "./store";
import { stageFailureProblems, workerStatus } from "./health";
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
        count(*) filter(where status='published')::int searchable,
        count(*) filter(where status='published' and not reviewed and confirmation is null)::int unverified_published,
        count(*) filter(where status='published' and confirmation is not null)::int confirmed_published,
        count(*) filter(where status='draft')::int drafts,
        count(*) filter(where status='published' and updated_at > now() - ($1 || ' hours')::interval)::int published_recently
        from public.brands`, [String(progressHours)])
    ).rows[0];
    // What a visitor can actually learn from the catalogue, which is the measure the
    // enrichment phase moves. A brand count on its own says nothing about this.
    const answers = (
      await db.query(`select count(*)::int published,
        count(*) filter (where has_investment)::int with_investment,
        count(*) filter (where has_fee)::int with_fee,
        count(*) filter (where has_royalty)::int with_royalty,
        count(*) filter (where has_outlet_city)::int with_outlet_city,
        count(*) filter (where has_enquiry_link)::int with_enquiry_link,
        count(*) filter (where not site_checked)::int never_checked,
        (select count(*) filter (where not site_settled)::int
          from private.collection_catalogue_answers) unsettled
        from private.collection_catalogue_answers where status='published'`)
    ).rows[0];
    const share = (n: number) =>
      answers.published ? Math.round((1000 * n) / answers.published) / 10 : 0;
    // A draft can be 'ready_for_admin_review' in storage yet already fail its own
    // recheck: auto-review holds it under the current gate, with no retry_after when
    // the cause will not resolve on its own (a dead page, a site's terms) and with one
    // when the cause looks transient (a timeout, a bad cert). Counting all of
    // 'ready_for_admin_review' as 'ready' reports work that is actually stuck, so this
    // splits it into what auto-review would actually try to publish next cycle
    // (ready) versus what it has already declined and is waiting on (held).
    const queue = (
      await db.query(`with last_hold as (
          select distinct on (task_key, details->>'revision') task_key,
            details->>'revision' revision, details->>'retry_after' retry_after
          from private.collection_audit
          where event='auto_review_hold' and details->>'gate'='v2'
          order by task_key, details->>'revision', id desc
        )
        select
          count(*) filter(where r.readiness='ready_for_admin_review'
            and (h.task_key is null or h.retry_after::timestamptz <= now()))::int ready,
          count(*) filter(where r.readiness='ready_for_admin_review'
            and h.task_key is not null and (h.retry_after is null or h.retry_after::timestamptz > now()))::int held,
          count(*) filter(where r.readiness='check_model')::int need_model,
          count(*) filter(where r.readiness='check_programme_evidence')::int need_evidence,
          count(*) filter(where r.readiness='resolve_conflict')::int need_conflict
        from private.collection_draft_readiness r
        left join last_hold h on h.task_key=r.slug and h.revision=r.revision::text`)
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
    const rates = (
      await db.query(`select
        count(*) filter (where event='editorial_publication')::int published,
        count(*) filter (where event='editorial_publication'
          and details->>'standing'='unverified')::int published_unverified,
        count(*) filter (where event='editorial_publication'
          and coalesce(details->>'standing','verified')='verified')::int published_verified,
        count(*) filter (where event='editorial_publication_hold')::int held,
        max(created_at) filter (where event='editorial_publication') last_publication
        from private.collection_audit
        where created_at > now() - ($1 || ' hours')::interval`, [String(progressHours)])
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
    // 'skipped_no_approvals' is only a problem when there is something actually
    // publishable sitting unpublished (queue.ready > 0): with none, it is the stage
    // correctly declining to publish what it just failed to reverify, not a stall.
    // 'skipped_by_request' is the operator's own --no-publish, never a problem.
    const skipped = workers
      .map((worker) => (worker.details as { publish?: { status?: string } } | null)?.publish?.status)
      .filter(
        (status) =>
          status &&
          status !== "ran" &&
          status !== "skipped_by_request" &&
          (status !== "skipped_no_approvals" || queue.ready > 0),
      );
    if (skipped.length)
      problems.push(`Publication stage did not run: ${[...new Set(skipped)].join(", ")}`);
    // The streak check above cannot see a stage that fails every other cycle, so the
    // loop's own per-stage tally is read as a rate as well.
    problems.push(...stageFailureProblems(workers));

    const report = {
      event: "monitor",
      healthy: problems.length === 0,
      problems,
      target,
      remaining: Math.max(0, target - counts.verified_published),
      brands: counts,
      // Over the reporting window, from the publication audit trail.
      publication: {
        window_hours: progressHours,
        published: rates.published,
        verified: rates.published_verified,
        unverified: rates.published_unverified,
        held: rates.held,
        last_publication: rates.last_publication,
      },
      // Depth, not just count: the share of published brands that can answer the
      // questions a visitor arrives with.
      visitor_answers: {
        investment: answers.with_investment + " (" + share(answers.with_investment) + "%)",
        franchise_fee: answers.with_fee + " (" + share(answers.with_fee) + "%)",
        royalty: answers.with_royalty + " (" + share(answers.with_royalty) + "%)",
        outlet_city: answers.with_outlet_city + " (" + share(answers.with_outlet_city) + "%)",
        enquiry_link: answers.with_enquiry_link + " (" + share(answers.with_enquiry_link) + "%)",
      },
      enrichment: {
        // The loop's own gate: whether any brand still has something worth trying.
        // A brand whose site robots or its terms exclude is settled, not checked.
        phase: answers.unsettled > 0 ? "enrich" : "discover",
        brands_unsettled: answers.unsettled,
        published_never_read: answers.never_checked,
      },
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
