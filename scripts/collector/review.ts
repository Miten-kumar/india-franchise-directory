import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    tier: { type: "string" },
    after: { type: "string" },
    limit: { type: "string" },
    note: { type: "string" },
  },
});
async function main() {
  const token = process.env.COLLECTOR_ADMIN_ACCESS_TOKEN;
  if (!token)
    throw Error(
      "Set COLLECTOR_ADMIN_ACCESS_TOKEN to a signed-in directory admin's access token",
    );
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  const [action = "list", ...refs] = positionals;
  if (!["list", "hold", "reject", "checked"].includes(action))
    throw Error("Unknown review action");
  const items = refs.map((ref) => {
    const m = /^([a-z0-9-]+)@(\d+)$/.exec(ref);
    if (!m) throw Error("Expected slug@revision");
    return { slug: m[1], revision: Number(m[2]) };
  });
  const result =
    action === "list"
      ? await client.rpc("collector_review_queue", {
          tier: values.tier ?? null,
          after_slug: values.after ?? "",
          batch_size: Number(values.limit ?? 25),
        })
      : await client.rpc("collector_review_batch", {
          items,
          disposition: action,
          review_note: values.note ?? "",
        });
  if (result.error) throw Error(result.error.message);
  console.log(JSON.stringify(result.data, null, 2));
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
