import "server-only";
import { createClient } from "@supabase/supabase-js";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret =
  process.env.FRANCHISEDEKHO_SERVER_SUPABASE_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY;
export const acceptsPublicWrites = Boolean(url && secret);
export function writeDb() {
  if (!url || !secret)
    throw Error("Private write credentials are unavailable.");
  return createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export function requestDigest(value: string) {
  if (!secret) throw Error("Private write credentials are unavailable.");
  return createHmac("sha256", secret).update(value).digest("hex");
}
export async function clientBucket() {
  const requestHeaders = await headers();
  // Trust a forwarded address only behind the configured Vercel edge. Other
  // deployments share a bucket unless they add a trusted ingress integration.
  const address = process.env.VERCEL
    ? requestHeaders.get("x-vercel-forwarded-for")?.split(",")[0]
    : null;
  return requestDigest(address?.trim() || "shared-ingress");
}
