import { appendFile, readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import {
  packetKey,
  possibleConflicts,
  requestAssistance,
  researchPacket,
} from "./assist";

async function main() {
  const [input, checkpoint, flag] = process.argv.slice(2);
  if (!input || !checkpoint || !["--check", "--apply"].includes(flag))
    throw Error(
      "Usage: franchise:assist -- <packets.json> <private-checkpoint.ndjson> --check|--apply",
    );
  if (input === checkpoint)
    throw Error("The checkpoint must be a separate file");
  const packets = z
    .array(researchPacket)
    .min(1)
    .max(25)
    .parse(JSON.parse(await readFile(input, "utf8")));
  const model = process.env.COLLECTOR_AI_MODEL;
  const token = process.env.OPENAI_API_KEY;
  if (flag === "--check") {
    console.log(
      JSON.stringify({
        validated: packets.length,
        configured: Boolean(model && token),
        providerCalls: 0,
      }),
    );
  } else {
    if (!model || !token || process.env.COLLECTOR_AI_ALLOW_PROVIDER !== "1")
      throw Error(
        "Set COLLECTOR_AI_MODEL, OPENAI_API_KEY and COLLECTOR_AI_ALLOW_PROVIDER=1 after checking packet reuse permission",
      );
    const old = await readFile(checkpoint, "utf8").catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
        return "";
      },
    );
    const entries = old
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    const finished = new Set(
      entries
        .filter((row) => row.status === "editor_review")
        .map((row) => row.key),
    );
    const inputRate = Number(
      process.env.COLLECTOR_AI_INPUT_USD_PER_MILLION?.trim() || NaN,
    );
    const outputRate = Number(
      process.env.COLLECTOR_AI_OUTPUT_USD_PER_MILLION?.trim() || NaN,
    );
    let failures = 0;
    for (const packet of packets) {
      const key = packetKey(packet);
      if (finished.has(key)) continue;
      let row;
      try {
        const result = await requestAssistance(packet, {
          token,
          model,
          attempts: 3,
        });
        const estimatedUsd =
          Number.isFinite(inputRate) &&
          Number.isFinite(outputRate) &&
          inputRate >= 0 &&
          outputRate >= 0
            ? (result.usage.input_tokens * inputRate +
                result.usage.output_tokens * outputRate) /
              1_000_000
            : null;
        const previous = entries
          .filter(
            (entry) =>
              entry.slug === packet.slug && entry.status === "editor_review",
          )
          .flatMap((entry) => entry.claims);
        row = {
          key,
          slug: packet.slug,
          source: packet.source,
          model,
          status: "editor_review",
          ...result,
          estimatedUsd,
          possibleConflicts: possibleConflicts([...previous, ...result.claims]),
        };
        finished.add(key);
      } catch (error) {
        failures++;
        row = {
          key,
          slug: packet.slug,
          source: packet.source,
          model,
          status: "retry_pending",
          reason:
            error instanceof Error &&
            /^Assisted extraction|^Provider requested/.test(error.message)
              ? error.message
              : "Extraction or evidence validation failed",
        };
      }
      await appendFile(checkpoint, JSON.stringify(row) + "\n", { mode: 0o600 });
      entries.push(row);
      console.log(
        JSON.stringify({ slug: packet.slug, key, status: row.status }),
      );
      await delay(1000);
    }
    if (failures) process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "Evidence assistance failed.",
  );
  process.exitCode = 1;
});
