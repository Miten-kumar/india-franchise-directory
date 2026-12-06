import { notFound } from "next/navigation";
import { Directory } from "@/components/directory";
import { investmentBands } from "@/lib/investment";

type Props = {
  params: Promise<{ band: string }>;
  searchParams: Promise<{ page?: string }>;
};
async function getBand(params: Props["params"]) {
  const { band } = await params;
  return investmentBands.find(({ value }) => value === band) ?? notFound();
}
export async function generateMetadata({ params }: Props) {
  const band = await getBand(params);
  return {
    title: "Franchises with documented investment " + band.label,
    description:
      "Compare documented franchise model setup investment in this budget range.",
    alternates: { canonical: "/investment/" + band.value },
  };
}
export default async function InvestmentPage({ params, searchParams }: Props) {
  const band = await getBand(params);
  return (
    <Directory
      title={"Franchises with documented investment " + band.label}
      collectionPath={"/investment/" + band.value}
      f={{
        investment: band.value,
        published: "1",
        page: (await searchParams).page,
      }}
    />
  );
}
