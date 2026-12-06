import Link from "next/link";
import { FinancialCalculator } from "@/components/financial-calculator";
export const metadata = {
  title: "Franchise investment and financial calculator",
  description:
    "Estimate franchise setup costs, monthly operating profit and payback using your own assumptions.",
  alternates: { canonical: "/calculators" },
};
export default function Page() {
  return (
    <div className="container page">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link href="/">Discover</Link>
        <span>/</span> Calculators
      </nav>
      <h1>Franchise financial calculator</h1>
      <p className="page-intro">
        Enter your own assumptions to estimate setup costs, monthly expenses and
        payback. Results are illustrative. FranchiseDekho stores none of your
        inputs.
      </p>
      <FinancialCalculator />
    </div>
  );
}
