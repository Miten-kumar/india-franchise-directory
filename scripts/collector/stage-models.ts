import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { getDomain } from "tldts";
import { z } from "zod";
import { brandSchema, dateOnly } from "../../lib/catalog";
import { publicUrl, sourceExcluded } from "./http";
import { connect, hash } from "./store";

const manifestSchema = z.array(z.strictObject({
  slug: brandSchema.shape.slug,
  website: z.url({ protocol: /^https$/ }),
  evidence: z.url({ protocol: /^https$/ }),
  revision: z.number().int().positive(),
  checked: dateOnly,
  models: brandSchema.shape.models.min(1),
})).min(1).max(100);

type DraftState = {
  slug: string;
  website: string;
  revision: number;
  readiness: string;
  model_count: number;
};

async function main() {
  const { values } = parseArgs({ options: { input: { type: "string" }, apply: { type: "boolean" } } });
  if (!values.input) throw Error("Supply a reviewed draft model manifest with --input");
  const input = await readFile(values.input, "utf8");
  const packets = manifestSchema.parse(JSON.parse(input));
  const slugs = packets.map(({ slug }) => slug);
  if (new Set(slugs).size !== slugs.length) throw Error("Duplicate draft in model manifest");
  for (const packet of packets) {
    const website = publicUrl(packet.website);
    const source = publicUrl(packet.evidence);
    if (sourceExcluded(source)) throw Error(`Draft model source excluded by site policy for ${packet.slug}`);
    const domain = getDomain(website.hostname, { allowPrivateDomains: true });
    if (!domain || domain !== getDomain(source.hostname, { allowPrivateDomains: true }) ||
        packet.models.some((model) => model.source !== packet.evidence))
      throw Error(`Use matching first-party evidence for every model in ${packet.slug}`);
  }

  const db = await connect();
  const readDrafts = async () => {
    const { rows } = await db.query<DraftState>(
      `select slug, revision, readiness, model_count, profile->>'website' website
       from private.collection_draft_readiness where slug=any($1)`, [slugs],
    );
    return new Map(rows.map((row) => [row.slug, row]));
  };
  try {
    await db.query("begin");
    if (values.apply) {
      await db.query("set local lock_timeout = '12s'");
      await db.query("select pg_advisory_xact_lock(731905,773)");
      await db.query("select private.collector_lock_identities()");
    }
    const before = await readDrafts();
    const eligible = packets.filter((packet) => {
      const draft = before.get(packet.slug);
      return draft?.revision === packet.revision && draft.website === packet.website &&
        draft.readiness === "check_model" && draft.model_count === 0;
    });
    const updated = eligible.map(({ slug }) => slug);
    const eligibleSlugs = new Set(updated);
    console.log(JSON.stringify({
      event: "draft_model_preflight", approved: packets.length, eligible: updated,
      skipped: slugs.filter((slug) => !eligibleSlugs.has(slug)),
    }));
    if (!values.apply || !eligible.length) return;

    const options = { reviewedDraftModelManifest: hash(input), approved: eligible };
    const { rows: [run] } = await db.query<{ id: string }>(
      "insert into private.collection_runs(mode,options) values('enrich',$1) returning id", [options],
    );
    for (const packet of eligible) {
      const { rows: [{ result }] } = await db.query<{ result: { action: string; fields?: { models?: string } } }>(
        "select private.collector_save($1,$2,$3,false) result",
        [packet.slug, { website: packet.website, models: packet.models }, packet.evidence],
      );
      if (result.action !== "updated" || result.fields?.models !== "applied")
        throw Error(`Draft model write changed before application for ${packet.slug}`);
      await db.query(
        "insert into private.collection_audit(run_id,task_key,event,details) values($1,$2,'reviewed_draft_models',$3)",
        [run.id, packet.slug, {
          priorRevision: packet.revision, source: packet.evidence, checked: packet.checked,
          modelCount: packet.models.length,
        }],
      );
    }
    const after = await readDrafts();
    for (const packet of eligible) {
      const draft = after.get(packet.slug);
      if (draft?.revision !== packet.revision + 1 || draft.model_count !== packet.models.length || draft.website !== packet.website)
        throw Error(`Could not verify the saved model for ${packet.slug}`);
    }
    const { rows: [counts] } = await db.query(
      `select count(*) filter(where status='published' and (reviewed or confirmation is not null))::int verified_published,
       count(*) filter(where status='draft')::int drafts from public.brands`,
    );
    await db.query("update private.collection_runs set status='complete',finished_at=now() where id=$1", [run.id]);
    await db.query("commit");
    console.log(JSON.stringify({
      event: "draft_model_batch", run: run.id, updated,
      newlyReady: updated.filter((slug) => after.get(slug)?.readiness === "ready_for_admin_review"), counts,
    }));
  } finally {
    await db.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
