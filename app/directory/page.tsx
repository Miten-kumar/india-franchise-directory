import { Directory } from "@/components/directory";

export const metadata = {
  title: "Franchise directory",
  alternates: { canonical: "/directory" },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filters = Object.fromEntries(
    Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
  );
  return <Directory f={filters} />;
}
