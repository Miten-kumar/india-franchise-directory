import { z } from "zod";
import { brandSchema } from "../../lib/catalog";

/** The contract between the reviewer and the publisher. It lives apart from the
 * publication command so a test, or any other reader, can check a manifest without
 * running that command's CLI. */
export const manifestSchema = z.array(z.strictObject({
  profile: brandSchema,
  revision: z.number().int().nonnegative(),
  evidenceReview: z.string().trim().min(15).max(2000),
  // The standing the review reached. A manifest without it predates the two
  // standings and is published verified, as it was reviewed to be.
  publishAs: z.enum(["verified", "unverified"]).default("verified"),
  // What the standing rests on. The reviewer decides it, because only the reviewer can
  // see whether the intake packet records a person reading a document or merely asserts
  // an evidence type. Inferring it here from the standing alone filed 4 publications as
  // human document checks that no person had made.
  basis: z.enum(["collector_first_party_programme", "human_document_check", "recorded_intake_packet", "identity_and_india_scope"])
    .optional(),
  sharedWebsite: z.strictObject({
    differentFrom: z.array(z.string().regex(/^[a-z0-9-]+$/)).min(1).max(100),
    source: z.url().refine((url) => url.startsWith("https://")),
  }).optional(),
})).min(1).max(200);
