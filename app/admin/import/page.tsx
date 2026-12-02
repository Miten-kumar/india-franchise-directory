import { requireAdmin } from "@/lib/admin";
import { ImportForm } from "@/components/forms";
import Link from "next/link";
export default async function Page() {
  await requireAdmin();
  return (
    <div className="narrow stack">
      <Link href="/admin" className="text-link">
        Back to dashboard
      </Link>
      <h1>Import drafts</h1>
      <ImportForm />
    </div>
  );
}
