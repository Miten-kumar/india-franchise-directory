import { hostname } from "node:os";
import type pg from "pg";

export type Phase =
  | "starting"
  | "collecting"
  | "reviewing"
  | "publishing"
  | "idle"
  | "recovering"
  | "stopped";

export const workerName = () =>
  process.env.COLLECTOR_WORKER_NAME || "collector@" + hostname();

// One row per supervised worker. Monitoring reads the heartbeat rather than the logs,
// so a process that dies, hangs or loops without progress is visible either way.
export async function heartbeat(
  db: pg.Client,
  phase: Phase,
  details: Record<string, unknown> = {},
  failure?: { error?: string; reset?: boolean },
) {
  try {
    await db.query(
      `insert into private.collection_worker_health as w
         (worker,hostname,pid,phase,cycle,consecutive_failures,last_error,details)
       values($1,$2,$3,$4,0,case when $5::text is null then 0 else 1 end,$5,$6)
       on conflict (worker) do update set
         hostname=excluded.hostname,pid=excluded.pid,phase=excluded.phase,
         heartbeat_at=now(),details=excluded.details,
         cycle=w.cycle+case when excluded.phase='idle' then 1 else 0 end,
         consecutive_failures=case when $7 then 0
           when $5::text is null then w.consecutive_failures
           else w.consecutive_failures+1 end,
         last_error=coalesce($5,w.last_error)`,
      [
        workerName(),
        hostname(),
        process.pid,
        phase,
        failure?.error ?? null,
        JSON.stringify(details),
        failure?.reset ?? false,
      ],
    );
  } catch {
    // Health reporting must never take the worker down.
  }
}

// A stage that fails every other cycle hides from consecutive_failures: the cycle in
// between resets the streak, so a collector losing half its discovery passes called
// itself healthy with problems: []. The supervised loop reports its own per-stage tally
// with each heartbeat, and this reads it as a rate. A fifth of the attempts is the line,
// taken only once there have been enough attempts for a rate to mean anything.
export type StageTally = { ran?: number; failed?: number };
export const stageFailureThreshold = { minimumAttempts: 4, failedShare: 0.2 };

export function stageFailureProblems(
  workers: { worker: string; last_error?: string | null; details?: unknown }[],
) {
  const problems: string[] = [];
  for (const worker of workers) {
    const tallies = (worker.details as { stage_attempts?: Record<string, StageTally> } | null)
      ?.stage_attempts;
    for (const [stage, tally] of Object.entries(tallies ?? {})) {
      const ran = Number(tally?.ran ?? 0);
      const failed = Number(tally?.failed ?? 0);
      if (ran < stageFailureThreshold.minimumAttempts) continue;
      if (failed / ran < stageFailureThreshold.failedShare) continue;
      problems.push(
        `${worker.worker} ${stage} stage failed ${failed} of ${ran} cycles: ${worker.last_error ?? "unknown"}`,
      );
    }
  }
  return problems;
}

export async function workerStatus(db: pg.Client) {
  const { rows } = await db.query(
    "select worker,hostname,pid,phase,cycle,consecutive_failures,last_error,age_seconds,stale,started_at,heartbeat_at,details from private.collection_worker_status order by worker",
  );
  return rows;
}
