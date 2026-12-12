import type { SupabaseClient } from "@supabase/supabase-js";
import { categories } from "@/lib/catalog";
import { contactTopics, waitlistTopics } from "@/lib/intake";
import { escapeLike } from "@/lib/search";

const brandTopics = Object.fromEntries(categories.map((c) => [c, c]));
const tables = {
  brand: "brand_submissions",
  waitlist: "waitlist_interests",
  contact: "contact_enquiries",
} as const;
const columnsByKind = {
  brand:
    "id,created_at,category,name,email,phone,brand,website,origin_city,origin_state,min_investment,max_investment,franchise_fee,area,outlets_count,message,logo_path,cover_path,status",
  waitlist: "id,created_at,category,name,email,phone,brand,city,budget,reason",
  contact: "id,created_at,category,name,email,message",
} as const;

export function inboxQuery(
  db: SupabaseClient,
  filters: { kind?: string; q?: string; category?: string; field?: string },
) {
  const kind =
    filters.kind === "brand" || filters.kind === "contact"
      ? filters.kind
      : "waitlist";
  const waitlist = kind === "waitlist";
  const topics =
    kind === "brand" ? brandTopics : kind === "contact" ? contactTopics : waitlistTopics;
  const category =
    filters.category && Object.hasOwn(topics, filters.category)
      ? filters.category
      : "";
  const q = filters.q?.trim().slice(0, 120) ?? "";
  const field =
    filters.field === "name" || (kind !== "contact" && filters.field === "brand")
      ? filters.field
      : "email";
  const columns = columnsByKind[kind];
  let query = db
    .from(tables[kind])
    .select(columns, { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id");
  if (category) query = query.eq("category", category);
  if (q) query = query.ilike(field, "%" + escapeLike(q) + "%");
  return {
    kind,
    waitlist,
    topics,
    category,
    q,
    field,
    query,
    columns: columns.split(","),
  };
}
