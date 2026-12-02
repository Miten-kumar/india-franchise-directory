import { Comparison } from "@/components/comparison";
import { listBrands } from "@/lib/db";
export const metadata = { title: "Compare franchises" };
export const dynamic = "force-dynamic";
export default async function Page() {
  return (
    <div className="container page">
      <h1>Compare franchises</h1>
      <p className="page-intro">Compare up to three brands side by side.</p>
      <Comparison brands={await listBrands()} />
    </div>
  );
}
