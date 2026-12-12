/** Builds an answer straight from the evidence packs, with no model call.
 * Used whenever AI explanation is off, fails, or fails validation, so the
 * advisor always has something to show. Built directly from facts the
 * ranking already trusts, so it does not need the model-answer validator.
 * See docs/AI_ADVISOR_PLAN.md. */
import type { EvidencePack } from "./evidence";
import type { Validated, ValidatedPick } from "./answer";

function pointsFor(pack: EvidencePack): ValidatedPick {
  const byLabel = new Map(pack.facts.map((f) => [f.label, f]));
  const reasons: { text: string; cite: string[] }[] = [];
  const cautions: { text: string; cite: string[] }[] = [];
  const { scores } = pack.fit;

  const investment = pack.facts.find((f) => f.label === "Investment");
  if (investment) {
    const text = "Documented investment: " + investment.value + ".";
    (scores.budget >= 70 ? reasons : scores.budget <= 30 ? cautions : reasons).push({
      text,
      cite: [investment.id],
    });
  }

  const area = byLabel.get("Area required");
  if (area) {
    const text = "Documented area requirement: " + area.value + ".";
    (scores.area >= 70 ? reasons : scores.area <= 30 ? cautions : reasons).push({ text, cite: [area.id] });
  }

  const territory = pack.facts.filter((f) => f.id.includes(".territory."));
  if (territory.length) {
    const text =
      scores.location >= 70
        ? "Documented territory in this location: " + territory[0].value + "."
        : "Territory on file for this location: " + territory[0].value + ".";
    (scores.location >= 50 ? reasons : cautions).push({
      text,
      cite: territory.slice(0, 2).map((f) => f.id),
    });
  }

  const fee = byLabel.get("Franchise fee");
  if (fee) reasons.push({ text: "Documented franchise fee: " + fee.value + ".", cite: [fee.id] });

  if (!reasons.length && pack.facts.length)
    reasons.push({ text: "Matches " + pack.category + ".", cite: [pack.facts[0].id] });

  return {
    slug: pack.slug,
    name: pack.name,
    category: pack.category,
    website: pack.website,
    reasons,
    cautions,
  };
}

export function templateAnswer(packs: EvidencePack[]): Validated {
  const picks = packs.map(pointsFor).filter((p) => p.reasons.length || p.cautions.length);
  const missing = [...new Set(packs.flatMap((p) => p.missing))].slice(0, 6);
  return {
    summary: picks.length
      ? `${picks.length} published brand${picks.length === 1 ? "" : "s"} matched what you described, ranked by how well their documented figures fit.`
      : "No published brand matched closely enough to recommend. Try widening the budget, category or location.",
    picks,
    missing,
    followUp: picks.length
      ? "Want to narrow this further by city, budget or category?"
      : "Would a different budget, category or city find a better match?",
    droppedPoints: 0,
    droppedPicks: 0,
  };
}
