import type { SupabaseClient } from "@supabase/supabase-js";
import { contactTopics, waitlistTopics } from "@/lib/intake";
import { escapeLike } from "@/lib/search";

export function inboxQuery(
  db: SupabaseClient,
  filters: { kind?: string; q?: string; category?: string; field?: string },
) {
  const waitlist = filters.kind !== "contact";
  const topics = waitlist ? waitlistTopics : contactTopics;
  const category =
    filters.category && Object.hasOwn(topics, filters.category)
      ? filters.category
      : "";
  const q = filters.q?.trim().slice(0, 120) ?? "";
  const field =
    filters.field === "name" || (waitlist && filters.field === "brand")
      ? filters.field
      : "email";
  const columns = waitlist
    ? "id,created_at,category,name,email,phone,brand,city,budget,reason"
    : "id,created_at,category,name,email,message";
  let query = db
    .from(waitlist ? "waitlist_interests" : "contact_enquiries")
    .select(columns, { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id");
  if (category) query = query.eq("category", category);
  if (q) query = query.ilike(field, "%" + escapeLike(q) + "%");
  return {
    waitlist,
    topics,
    category,
    q,
    field,
    query,
    columns: columns.split(","),
  };
}
