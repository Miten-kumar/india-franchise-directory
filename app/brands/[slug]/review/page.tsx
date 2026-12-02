import { notFound } from "next/navigation";
import Link from "next/link";
import { getPublicProfile, connected } from "@/lib/db";
import { ReviewForm } from "@/components/forms";
export const metadata = {
  title: "Brand profile review",
  robots: { index: false },
};
export default async function Page({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params,
    b = await getPublicProfile(slug);
  if (!b) notFound();
  return (
    <div className="container narrow page">
      <Link className="text-link" href={"/brands/" + slug}>
        Back to {b.name}
      </Link>
      <h1>Review {b.name}</h1>
      <p className="page-intro">
        Brand representatives can confirm details, suggest corrections, or
        request removal. Each submission goes to an editor for review.
      </p>
      <ReviewForm revision={b.revision} slug={slug} enabled={connected} />
    </div>
  );
}
