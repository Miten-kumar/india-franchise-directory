import { notFound } from "next/navigation";
import { Directory } from "@/components/directory";

import { categories, slugify } from "@/lib/catalog";
type Props = {
  searchParams: Promise<{ page?: string }>;
  params: Promise<{ category: string }>;
};
async function resolve(p: Props) {
  const { category } = await p.params;
  const c = categories.find((c) => slugify(c) === category);
  if (!c) notFound();
  return c;
}
export async function generateMetadata(p: Props) {
  const c = await resolve(p);
  return {
    title: c + " franchises in India",
    description: "Compare sourced " + c + " franchise profiles across India.",
    alternates: { canonical: "/categories/" + slugify(c) },
  };
}
export default async function Page(p: Props) {
  const c = await resolve(p);
  return (
    <Directory
      collectionPath={"/categories/" + slugify(c)}
      f={{ category: c, published: "1", page: (await p.searchParams).page }}
      title={c + " franchises"}
    />
  );
}
