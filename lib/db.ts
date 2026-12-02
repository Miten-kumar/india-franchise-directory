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
export const listBrands = cache(async (admin = false): Promise<Brand[]> => {
  if (!connected && !admin)
    return raw.map((x) => {
      const p = brandSchema.parse(x);
      return {
        ...p,
        status: "published",
        reviewed: false,
        updated: p.sources
          .map((s) => s.checked)
          .sort()
          .at(-1)!,
        revision: 1,
        confirmation: null,
      };
    });
  const db = admin ? await adminDb() : publicDb();
  const all: Brand[] = [];
  for (let start = 0; ; start += 500) {
    let query = db
      .from("brands")
      .select(columns)
      .order("slug")
      .range(start, start + 499);
    if (!admin) query = query.eq("status", "published");
    const { data, error } = await query;
    if (error)
      throw new Error(
        "Catalogue unavailable. Check the Supabase connection and migrations.",
      );
    all.push(...(data as unknown as Row[]).map(toBrand));
    if (data.length < 500) break;
  }
  return all;
});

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
export const listPreviewIdentities = cache(
  async (): Promise<PreviewSummary[]> => {
    if (!connected) return [];
    const db = publicDb();
    const rows: PreviewSummary[] = [];
    for (let start = 0; ; start += 500) {
      const { data, error } = await db
        .from("brand_previews")
        .select("slug,name,category,updated")
        .order("slug")
        .range(start, start + 499);
      if (error) throw Error(error.message);
      rows.push(...data);
      if (data.length < 500) return rows;
    }
  },
);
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
