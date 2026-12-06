import { unstable_cache } from "next/cache";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { cache } from "react";
import raw from "@/data/brands.json";
import { brandSchema, type Brand, type Profile } from "./catalog";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const connected = Boolean(url && key);
export function publicDb() {
  if (!url || !key) throw new Error("Connect Supabase to enable submissions.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export async function sessionDb() {
  if (!url || !key) throw new Error("Configure Supabase first.");
  const jar = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (items) => {
        try {
          items.forEach(({ name, value, options }) =>
            jar.set(name, value, options),
          );
        } catch {
          /* Server components cannot write cookies. Proxy refreshes the session. */
        }
      },
    },
  });
}
export async function adminDb() {
  const db = await sessionDb();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) throw new Error("Admin sign-in required.");
  const { data, error } = await db
    .from("directory_admins")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error || !data) throw new Error("Admin membership required.");
  return db;
}
const columns =
  "slug,profile,status,updated_at,revision,reviewed,confirmation,outlet_locations(state,city,source),franchise_territories(state,city,status,source)";
type Row = {
  slug: string;
  profile: Omit<Profile, "slug" | "locations" | "territories">;
  status: Brand["status"];
  updated_at: string;
  revision: number;
  reviewed: boolean;
  confirmation: Brand["confirmation"];
  outlet_locations: Profile["locations"];
  franchise_territories: Profile["territories"];
};
function toBrand(r: Row): Brand {
  return {
    ...r.profile,
    slug: r.slug,
    status: r.status,
    updated: r.updated_at,
    revision: r.revision,
    reviewed: r.reviewed,
    confirmation: r.confirmation,
    locations: r.outlet_locations,
    territories: r.franchise_territories.map((t) => ({
      ...t,
      city: t.city ?? undefined,
    })),
  };
}
const pageSize = 250;
const publicCache = { revalidate: 60, tags: ["public-catalogue"] };

const publishedBrandPage = unstable_cache(async (start: number) => {
  const { data, error, count } = await publicDb()
    .from("brands").select(columns, start === 0 ? { count: "exact" } : {})
    .eq("status", "published").order("slug").range(start, start + pageSize - 1);
  if (error) throw Error("Unable to load published brands.");
  return { rows: (data as unknown as Row[]).map(toBrand), count };
}, ["directory-published-page"], publicCache);

async function publicPages<T extends { slug: string }>(read: (start: number) => Promise<{ rows: T[]; count: number | null }>) {
  const first = await read(0);
  const starts = Array.from({ length: Math.max(0, Math.ceil((first.count ?? 0) / pageSize) - 1) },
    (_, index) => (index + 1) * pageSize);
  const rows = [...first.rows];
  for (let index = 0; index < starts.length; index += 4) {
    const pages = await Promise.all(starts.slice(index, index + 4).map(read));
    for (const page of pages) rows.push(...page.rows);
  }
  return [...new Map(rows.map((row) => [row.slug, row])).values()];
}

export const listBrands = cache(async (admin = false): Promise<Brand[]> => {
  if (!admin) {
    if (connected) return publicPages(publishedBrandPage);
    return raw.map((x) => {
      const p = brandSchema.parse(x);
      return {
        ...p,
        status: "published",
        reviewed: false,
        updated: p.sources.map((s) => s.checked).sort().at(-1)!,
        revision: 1,
        confirmation: null,
      };
    });
  }
  const db = await adminDb();
  const all: Brand[] = [];
  for (let start = 0; ; start += 500) {
    const { data, error } = await db.from("brands").select(columns).order("slug").range(start, start + 499);
    if (error) throw Error("Unable to load editorial brands.");
    all.push(...(data as unknown as Row[]).map(toBrand));
    if (data.length < 500) return all;
  }
});

export const listListedAddressCities = unstable_cache(async () => {
  if (!connected) return [];
  const db = publicDb();
  const locations: { brand_slug: string; city: string; state: string; source: string }[] = [];
  for (let start = 0; ; start += 500) {
    const { data, error } = await db.from("brand_outlets")
      .select("brand_slug,city,state,source").eq("listing_status", "listed")
      .order("brand_slug").order("outlet_key").range(start, start + 499);
    if (error?.code === "PGRST205" || error?.code === "42P01") return [];
    if (error) throw Error("Unable to load locations from listed addresses.");
    locations.push(...data);
    if (data.length < 500) return locations;
  }
}, ["directory-listed-address-cities"], publicCache);

export const getBrand = cache(
  async (slug: string, admin = false): Promise<Brand | null> => {
    if (!connected && !admin)
      return (await listBrands()).find((b) => b.slug === slug) ?? null;
    const db = admin ? await adminDb() : publicDb();
    let q = db.from("brands").select(columns).eq("slug", slug);
    if (!admin) q = q.eq("status", "published");
    const { data, error } = await q.maybeSingle();
    if (error) throw Error(error.message);
    return data ? toBrand(data as unknown as Row) : null;
  },
);

export type PreviewIdentity = Pick<Brand, "slug" | "name" | "category">;
type PreviewSummary = PreviewIdentity & Pick<Brand, "updated">;
export type BrandPreview = PreviewSummary & {
  kind: "preview";
  website: string | null;
  revision: number;
};
const releasedPreviewPage = unstable_cache(async (start: number) => {
  const { data, error, count } = await publicDb()
    .from("brand_previews").select("slug,name,category,updated", start === 0 ? { count: "exact" } : {})
    .order("slug").range(start, start + pageSize - 1);
  if (error) throw Error("Unable to load released previews.");
  return { rows: data as PreviewSummary[], count };
}, ["directory-released-preview-page"], publicCache);
export const listPreviewIdentities = cache(() => connected ? publicPages(releasedPreviewPage) : Promise.resolve([]));
export const listPublicSearchIdentities = cache(async () => {
  if (!connected) return listBrands();
  const db = publicDb();
  const rows: (PreviewIdentity)[] = [];
  for (let start = 0; ; start += 500) {
    const { data, error } = await db.from("brands")
      .select("slug,name:profile->>name,category:profile->>category")
      .eq("status", "published").order("slug").range(start, start + 499);
    if (error) throw Error("Unable to load brand search suggestions.");
    rows.push(...data as typeof rows);
    if (data.length < 500) return rows;
  }
});

export const getPublicProfile = cache(
  async (slug: string): Promise<Brand | BrandPreview | null> => {
    const published = await getBrand(slug);
    if (published || !connected) return published;
    const { data, error } = await publicDb()
      .from("brand_previews")
      .select("slug,name,category,updated,website,revision")
      .eq("slug", slug)
      .maybeSingle();
    if (error) throw Error(error.message);
    return data && { ...data, kind: "preview" };
  },
);

export async function getBrandOutlets(slug: string) {
  if (!connected) return null;
  const { data, count, error } = await publicDb()
    .from("brand_outlets")
    .select("outlet_key,name,address,state,city,source,checked_on,ownership", {
      count: "exact",
    })
    .eq("brand_slug", slug)
    .eq("listing_status", "listed")
    .order("state")
    .order("city")
    .order("outlet_key")
    .limit(25);
  if (error || !data?.length) return null;
  return { rows: data, count: count ?? data.length };
}
