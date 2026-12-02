import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key)
  throw Error(
    "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for the target project.",
  );
const db = createClient(url, key, { auth: { persistSession: false } });
const brands = JSON.parse(
  await readFile(new URL("../data/brands.json", import.meta.url), "utf8"),
);
let created = 0,
  skipped = 0;
for (const p of brands) {
  const { error } = await db.rpc("save_brand", {
    p_data: p,
    p_status: "published",
    p_reviewed: false,
    p_revision: 0,
  });
  if (error?.code === "23505") {
    skipped++;
    continue;
  }
  if (error) throw Error(p.slug + ": " + error.message);
  created++;
}
console.log(
  "Loaded " +
    created +
    " sourced profiles. Skipped " +
    skipped +
    " existing names or URLs.",
);
