import type { Metadata } from "next";
import { AdvisorForm } from "@/components/advisor-form";

export const metadata: Metadata = {
  title: "AI franchise advisor",
  description:
    "Describe your budget, location and category in one sentence and get a shortlist of published franchises, every figure cited to its source.",
  alternates: { canonical: "/advisor" },
};

export default function Page() {
  return (
    <div className="container page">
      <h1>Ask the advisor</h1>
      <p className="page-intro">
        Describe your budget, space and category in one sentence. The advisor ranks
        published brands from documented figures and cites its source for every number.
      </p>
      <AdvisorForm />
    </div>
  );
}
