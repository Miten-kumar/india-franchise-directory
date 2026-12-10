import assert from "node:assert/strict";
import { test } from "node:test";
import {
  brandSchema,
  isVerified,
  matches,
  verification,
  type Brand,
} from "../lib/catalog";
import { discoveryFilters, verificationOptions } from "../lib/discovery-filters";
import { stageFailureProblems } from "../scripts/collector/health";
import { manifestSchema } from "../scripts/collector/manifest";
import records from "../data/brands.json";

const brand = (over: Partial<Brand> = {}): Brand => ({
  ...brandSchema.parse(records[0]),
  status: "published",
  updated: "2026-12-01",
  revision: 1,
  reviewed: false,
  confirmation: null,
  ...over,
});

test("publication and verification are separate states", () => {
  assert.equal(verification(brand()), "unverified");
  assert.equal(verification(brand({ reviewed: true })), "verified");
  assert.equal(
    verification(
      brand({ reviewed: false, confirmation: { scope: "All India", date: "2026-11-01" } }),
    ),
    "confirmed",
  );
  // A published brand is searchable whatever its standing.
  assert.equal(isVerified(brand()), false);
  assert.equal(isVerified(brand({ reviewed: true })), true);
});

test("the verification filter narrows without creating a second catalogue", () => {
  const unverified = brand();
  const verified = brand({ reviewed: true });
  // Default: both kinds are in the catalogue.
  assert.ok(matches(unverified, {}));
  assert.ok(matches(verified, {}));
  assert.ok(matches(verified, { verification: "verified" }));
  assert.equal(matches(unverified, { verification: "verified" }), false);
  assert.ok(matches(unverified, { verification: "unverified" }));
  assert.equal(matches(verified, { verification: "unverified" }), false);
  // A representative confirmation counts as verified, not as its own filter.
  const confirmed = brand({
    reviewed: false,
    confirmation: { scope: "All India", date: "2026-11-01" },
  });
  assert.ok(matches(confirmed, { verification: "verified" }));
});

test("only the published verification values survive the filter parser", () => {
  assert.deepEqual(discoveryFilters({ verification: "verified" }), {
    verification: "verified",
  });
  assert.deepEqual(discoveryFilters({ verification: "unverified" }), {
    verification: "unverified",
  });
  assert.deepEqual(discoveryFilters({ verification: "all" }), {});
  assert.deepEqual(discoveryFilters({ verification: "' or 1=1 --" }), {});
  assert.deepEqual(
    verificationOptions.map(({ value }) => value),
    ["verified", "unverified"],
  );
});

test("verifying a brand does not change the searchable brand count", () => {
  const before = [brand({ slug: "a" }), brand({ slug: "b", reviewed: true })];
  const after = before.map((b) => ({ ...b, reviewed: true }));
  const searchable = (list: Brand[]) =>
    new Set(list.filter((b) => b.status === "published").map((b) => b.slug)).size;
  assert.equal(searchable(after), searchable(before));
  assert.equal(after.filter(isVerified).length, 2);
  assert.equal(before.filter(isVerified).length, 1);
});

// The spec's own complaint about monitoring was that a stage which did not do its work
// reported success. The publication case is covered by the pipeline's status field; this
// covers the subtler one, a stage that fails intermittently and so never builds a streak.
test("monitoring sees a stage that fails every other cycle", () => {
  const worker = (stage_attempts: Record<string, { ran: number; failed: number }>) => [
    { worker: "collector@test", last_error: "collect exited with code 1", details: { stage_attempts } },
  ];

  assert.deepEqual(stageFailureProblems(worker({ collect: { ran: 12, failed: 6 } })), [
    "collector@test collect stage failed 6 of 12 cycles: collect exited with code 1",
  ]);
  // consecutive_failures would read zero here, because every failure is followed by a
  // cycle that succeeds and resets the streak.
  assert.deepEqual(stageFailureProblems(worker({ collect: { ran: 12, failed: 0 } })), []);
  // One bad cycle in a long run is not a fault, and a short run is not yet a rate.
  assert.deepEqual(stageFailureProblems(worker({ collect: { ran: 12, failed: 1 } })), []);
  assert.deepEqual(stageFailureProblems(worker({ collect: { ran: 3, failed: 3 } })), []);
  // A worker that has not reported a tally is not accused of anything.
  assert.deepEqual(stageFailureProblems([{ worker: "collector@test", details: null }]), []);
  assert.deepEqual(stageFailureProblems(worker({})), []);
});

// The collector gate publishes an established Indian brand with an unverified
// standing when the programme text could not be re-derived. The manifest it writes
// has to be one the publisher accepts, so the two schemas are checked against each
// other here rather than discovered at publication time.
test("an identity-only standing is publishable as unverified", () => {
  const entry = {
    profile: brandSchema.parse(records[0]),
    revision: 2,
    evidenceReview:
      "Automated editorial review (collector gate v2, confirmation: identity, standing: unverified).",
    publishAs: "unverified" as const,
    basis: "identity_and_india_scope" as const,
  };
  const parsed = manifestSchema.parse([entry]);
  assert.equal(parsed[0].publishAs, "unverified");
  assert.equal(parsed[0].basis, "identity_and_india_scope");
  // The standing never reads as verified, whatever the basis records.
  assert.equal(verification(brand({ reviewed: false })), "unverified");
  // A basis the publisher does not know must not slip through unnoticed.
  assert.throws(() =>
    manifestSchema.parse([{ ...entry, basis: "identity_assumed" }]),
  );
});
