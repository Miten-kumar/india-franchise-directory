import { notFound } from "next/navigation";
import { Directory } from "@/components/directory";

import { states, slugify } from "@/lib/catalog";
import { locationPath } from "@/lib/geo";
type Props = {
  searchParams: Promise<{ page?: string }>;
  params: Promise<{ state: string }>;
};
async function get(p: Props) {
  const { state } = await p.params;
  const s = states.find((s) => slugify(s) === state);
  if (!s) notFound();
  return s;
}
export async function generateMetadata(p: Props) {
  const s = await get(p);
  return {
    title: "Franchises in " + s,
    description:
      "Discover brands with documented outlets or territory records in " +
      s +
      ".",
    alternates: { canonical: locationPath(s) },
  };
}
export default async function Page(p: Props) {
  const s = await get(p);
  return (
    <Directory
      collectionPath={locationPath(s)}
      f={{ state: s, page: (await p.searchParams).page }}
      title={"Franchises in " + s}
    />
  );
}
