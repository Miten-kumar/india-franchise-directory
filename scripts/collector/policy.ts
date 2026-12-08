import type pg from "pg";
import {
  SCREENER_VERSION,
  enableAutomatedScreening,
  hydratePolicies,
  type PolicyDecision,
} from "./http";

// Screening decisions are buffered so the policy check stays synchronous, then written
// with their archived text. A decision that is never flushed is simply re-screened.
const pending: PolicyDecision[] = [];

export const automatedTermsEnabled = () =>
  (process.env.COLLECTOR_AUTOMATED_TERMS ?? "on").toLowerCase() !== "off";

export async function loadPolicies(db: pg.Client) {
  const { rows } = await db.query<{
    host: string;
    path: string;
    sha256: string;
    decision: string;
    screener: number;
  }>(
    `select host,path,sha256,decision,screener from private.collection_source_policies
     where decision='permitted' and screener>=$1`,
    [SCREENER_VERSION],
  );
  return hydratePolicies(rows);
}

export function startScreening() {
  if (!automatedTermsEnabled()) return false;
  enableAutomatedScreening((decision) => pending.push(decision));
  return true;
}

export async function flushPolicies(db: pg.Client) {
  if (!pending.length) return 0;
  const batch = pending.splice(0, pending.length);
  let written = 0;
  for (const d of batch) {
    try {
      await db.query(
        "select private.collector_record_policy($1,$2,$3,$4,$5,$6,$7)",
        [d.host, d.path, d.sha256, d.decision, d.matched ?? null, d.excerpt, d.screener],
      );
      written++;
    } catch {
      // A decision that cannot be stored is re-screened on the next visit.
    }
  }
  return written;
}

export const pendingPolicies = () => pending.length;

export async function policySummary(db: pg.Client) {
  const { rows } = await db.query<{ decision: string; n: string }>(
    "select decision,count(*) n from private.collection_source_policies group by decision",
  );
  return Object.fromEntries(rows.map((r) => [r.decision, Number(r.n)]));
}
