import { createClient } from "@supabase/supabase-js";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (
  !url ||
  !["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname) ||
  process.env.VERCEL
)
  throw Error("The demo seed requires a loopback Supabase URL outside Vercel.");
if (!key) throw Error("Set the local service-role key.");
const p = {
  slug: "demo-neighbourhood-books",
  name: "Demo Neighbourhood Books",
  category: "Retail",
  description: "Fictional local demo for testing the editorial workflow.",
  website: "https://example.com",
  models: [],
  sources: [],
  locations: [],
  territories: [],
};
const db = createClient(url, key, { auth: { persistSession: false } });
const { error } = await db.rpc("save_brand", {
  p_data: p,
  p_status: "draft",
  p_reviewed: false,
  p_revision: 0,
});
if (error && error.code !== "23505") throw Error(error.message);
console.log("Local demo draft is ready.");
