import { Comparison } from "@/components/comparison";
import { listPublicSearchIdentities } from "@/lib/db";
export const metadata = {
  title: "Compare franchises",
  robots: { index: false, follow: true },
};
export const dynamic = "force-dynamic";
export default async function Page() {
  const brands = await listPublicSearchIdentities();
  return (
    <div className="container page">
      <h1>Compare franchises</h1>
      <p className="page-intro">Compare up to three brands side by side.</p>
      <Comparison brands={brands.map(({ slug, name }) => ({ slug, name }))} />
    </div>
  );
}
