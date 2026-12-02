import { redirect } from "next/navigation";
import { adminDb, connected } from "./db";
export async function requireAdmin() {
  if (!connected) redirect("/admin/login");
  try {
    return await adminDb();
  } catch {
    redirect("/admin/login");
  }
}
