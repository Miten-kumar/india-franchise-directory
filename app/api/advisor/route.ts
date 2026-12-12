import { z } from "zod";
import { listBrands, listPublicSearchIdentities } from "@/lib/db";
import { matches } from "@/lib/catalog";
import { parseIntent } from "@/lib/intelligence/intent";
import { fitScore, type AdvisorProfile } from "@/lib/advisor/fit";
import { evidencePack } from "@/lib/advisor/evidence";
import { templateAnswer } from "@/lib/advisor/template";
import { requestExplanation } from "@/lib/advisor/explain";
import { validateAnswer, type Validated } from "@/lib/advisor/answer";
import type { EvidencePack } from "@/lib/advisor/evidence";
import { acceptsPublicWrites, clientBucket, writeDb } from "@/lib/write-db";

/** The UI needs the actual source URL and checked date behind each cite id
 * the answer used, so each kept pick carries its pack's facts along. */
function withFacts(result: Validated, packs: EvidencePack[]) {
  const byPack = new Map(packs.map((p) => [p.slug, p]));
  return {
    ...result,
    picks: result.picks.map((pick) => ({ ...pick, facts: byPack.get(pick.slug)?.facts ?? [] })),
  };
}

const body = z.object({ query: z.string().trim().min(2).max(300) });

const aiModel = process.env.ADVISOR_AI_MODEL;
const aiEnabled = process.env.ADVISOR_AI_ENABLED === "1" && Boolean(aiModel) && Boolean(process.env.OPENAI_API_KEY);

export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") !== "same-origin")
    return new Response(null, { status: 403 });
  let parsed;
  try {
    parsed = body.parse(await request.json());
  } catch {
    return Response.json({ error: "Describe your budget, location or category in a sentence." }, { status: 400 });
  }

  if (acceptsPublicWrites) {
    const { data, error } = await writeDb().rpc("admit_advisor_request", { p_client: await clientBucket() });
    if (error) return Response.json({ error: "The advisor is unavailable right now." }, { status: 503 });
    if (!data) return Response.json({ error: "Too many requests. Try again in a few minutes." }, { status: 429 });
  }

  const identities = await listPublicSearchIdentities();
  const intent = parseIntent(parsed.query, { brands: identities.map((b) => b.name) });
  const brands = await listBrands();
  const candidates = brands.filter((b) => matches(b, intent.filters));

  const profile: AdvisorProfile = {
    budget: intent.filters.budget ? Number(intent.filters.budget) : undefined,
    city: intent.filters.city,
    state: intent.filters.state,
    category: intent.filters.category,
  };
  const ranked = candidates
    .map((brand) => ({ brand, fit: fitScore(brand, profile) }))
    .sort((a, b) => b.fit.total - a.fit.total)
    .slice(0, 5);
  const packs = ranked.map(({ brand, fit }) => evidencePack(brand, fit));

  if (!packs.length) {
    return Response.json({
      filters: intent.filters,
      matched: intent.matched,
      usedModel: false,
      ...withFacts(templateAnswer(packs), packs),
    });
  }

  if (aiEnabled) {
    try {
      const answer = await requestExplanation(parsed.query, packs, {
        token: process.env.OPENAI_API_KEY!,
        model: aiModel!,
      });
      const validated = validateAnswer(answer, packs);
      if (validated.picks.length)
        return Response.json({
          filters: intent.filters,
          matched: intent.matched,
          usedModel: true,
          ...withFacts(validated, packs),
        });
    } catch (error) {
      console.error("advisor_explain_failed", { error: String(error) });
    }
  }

  return Response.json({
    filters: intent.filters,
    matched: intent.matched,
    usedModel: false,
    ...withFacts(templateAnswer(packs), packs),
  });
}
