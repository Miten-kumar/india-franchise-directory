import { publishedCities } from "@/lib/directory-page";
import { notFound } from "next/navigation";
import { Directory } from "@/components/directory";

import { states, slugify } from "@/lib/catalog";
import { locationPath } from "@/lib/geo";
type Props = {
  searchParams: Promise<{ page?: string }>;
  params: Promise<{ state: string; city: string }>;
};
async function get(p: Props) {
  const { state, city } = await p.params;
  const s = states.find((s) => slugify(s) === state);
  if (!s) notFound();
  const c = (await publishedCities(s)).find((c) => slugify(c) === city);
  if (!c) notFound();
  return { s, c };
}
export async function generateMetadata(p: Props) {
  const { s, c } = await get(p);
  return {
    title: "Franchises in " + c + ", " + s,
    description:
      "Explore published franchise profiles with location evidence in " +
      c +
      ".",
    alternates: { canonical: locationPath(s, c) },
  };
}
export default async function Page(p: Props) {
  const { s, c } = await get(p);
  return (
    <Directory
      collectionPath={locationPath(s, c)}
      f={{ state: s, city: c, page: (await p.searchParams).page }}
      title={"Franchises in " + c}
    />
  );
}
