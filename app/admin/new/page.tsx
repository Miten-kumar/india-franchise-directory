import { requireAdmin } from "@/lib/admin";
import { Editor } from "@/components/editor";
import Link from "next/link";
export default async function Page() {
  await requireAdmin();
  return (
    <div className="narrow stack">
      <Link className="text-link" href="/admin">
        Back to dashboard
      </Link>
      <h1>Create a draft</h1>
      <Editor />
    </div>
  );
}
