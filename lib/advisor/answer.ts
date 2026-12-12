/** The advisor's answer shape and its validator. A model may only explain a
 * ranking computed elsewhere (see fit.ts) and may only cite facts an
 * evidence pack already carries (see evidence.ts); this module is the gate
 * that enforces both, mirroring validateClaims in
 * scripts/collector/assist.ts. See docs/AI_ADVISOR_PLAN.md. */
import { z } from "zod";
import type { EvidencePack } from "./evidence";

const point = z.object({
  text: z.string().trim().min(1).max(280),
  cite: z.array(z.string().trim().min(1).max(160)).max(6),
});
export const pickSchema = z.object({
  slug: z.string().trim().min(1).max(100),
  reasons: z.array(point).max(5),
  cautions: z.array(point).max(5),
});
export const answerSchema = z
  .object({
    summary: z.string().trim().min(1).max(400),
    picks: z.array(pickSchema).max(5),
    missing: z.array(z.string().trim().min(1).max(160)).max(10),
    followUp: z.string().trim().min(1).max(200).nullable(),
  })
  .strict();
export type Answer = z.infer<typeof answerSchema>;

/** Figures a visitor would read as a claimed fact: rupee amounts, lakh/crore
 * amounts and square-foot sizes. A point making one of these claims must cite
 * a fact whose own value contains the same number, or it is unsupported. */
function claimedNumbers(text: string) {
  return [...text.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => m[0].replace(/,/g, ""));
}

export type ValidatedPick = {
  slug: string;
  name: string;
  category: string;
  website: string;
  reasons: { text: string; cite: string[] }[];
  cautions: { text: string; cite: string[] }[];
};

export type Validated = {
  summary: string;
  picks: ValidatedPick[];
  missing: string[];
  followUp: string | null;
  droppedPoints: number;
  droppedPicks: number;
};

export function validateAnswer(answer: Answer, packs: EvidencePack[]): Validated {
  const byPack = new Map(packs.map((p) => [p.slug, p]));
  let droppedPoints = 0;
  let droppedPicks = 0;

  const keepPoints = (points: { text: string; cite: string[] }[], factIds: Set<string>, facts: Map<string, string>) => {
    const kept: { text: string; cite: string[] }[] = [];
    for (const point of points) {
      const cite = point.cite.filter((id) => factIds.has(id));
      const numbers = claimedNumbers(point.text);
      const backed = numbers.every((n) => cite.some((id) => facts.get(id)?.includes(n)));
      if (cite.length === point.cite.length && backed && cite.length) kept.push({ ...point, cite });
      else droppedPoints++;
    }
    return kept;
  };

  const picks: ValidatedPick[] = [];
  for (const pick of answer.picks) {
    const pack = byPack.get(pick.slug);
    if (!pack) {
      droppedPicks++;
      continue;
    }
    const factIds = new Set(pack.facts.map((f) => f.id));
    const facts = new Map(pack.facts.map((f) => [f.id, f.value]));
    const reasons = keepPoints(pick.reasons, factIds, facts);
    const cautions = keepPoints(pick.cautions, factIds, facts);
    if (!reasons.length) {
      droppedPicks++;
      continue;
    }
    picks.push({ slug: pack.slug, name: pack.name, category: pack.category, website: pack.website, reasons, cautions });
  }

  return {
    summary: answer.summary,
    picks,
    missing: answer.missing,
    followUp: answer.followUp,
    droppedPoints,
    droppedPicks,
  };
}
