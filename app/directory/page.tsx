import { discoveryFilters } from "@/lib/discovery-filters";
import { Directory } from "@/components/directory";

const meta = {
  title: "Franchise directory",
  alternates: { canonical: "/directory" },
};
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return Object.keys(discoveryFilters(params)).length > 0
    ? { ...meta, robots: { index: false, follow: true } }
    : meta;
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filters = discoveryFilters(params);
  return <Directory f={filters} />;
}
