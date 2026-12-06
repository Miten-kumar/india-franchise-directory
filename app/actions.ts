"use server";
import { redirect } from "next/navigation";
import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { adminDb, listBrands, publicDb, sessionDb } from "@/lib/db";
import { brandSchema } from "@/lib/catalog";
import { readDrafts } from "@/lib/csv";
export type FormResult = { error?: string; success?: string };
const val = (fd: FormData, key: string) => String(fd.get(key) || "").trim();
const failure = (error: unknown): FormResult => {
  console.error("editorial_action_failed", { errorType: error instanceof Error ? error.name : "unknown" });
  return { error: "Unable to complete the request. Please try again." };
};
export async function login(_: FormResult, fd: FormData): Promise<FormResult> {
  try {
    const db = await sessionDb();
    const { error } = await db.auth.signInWithPassword({
      email: val(fd, "email"),
      password: String(fd.get("password") || ""),
    });
    if (error)
      return { error: "Sign-in failed. Check your email and password." };
    try {
      await adminDb();
    } catch {
      await db.auth.signOut();
      return { error: "This account does not have admin access." };
    }
  } catch (e) {
    return failure(e);
  }
  redirect("/admin");
}
export async function logout() {
  const db = await sessionDb();
  await db.auth.signOut();
  redirect("/admin/login");
}
export async function saveProfile(
  _: FormResult,
  fd: FormData,
): Promise<FormResult> {
  let slug = "";
  try {
    const db = await adminDb();
    const p = brandSchema.safeParse(JSON.parse(val(fd, "payload")));
    if (!p.success)
      return {
        error: p.error.issues
          .map((i) => i.path.join(".") + " — " + i.message)
          .join("\n"),
      };
    slug = p.data.slug;
    const status = val(fd, "intent") === "publish" ? "published" : "draft",
      reviewed = status === "published" && val(fd, "checked") === "on";
    if (
      status === "published" &&
      (!reviewed || !p.data.sources.length || !p.data.models.length)
    )
      return {
        error:
          "Review the official sources, document the franchise model, and check the review box before publishing.",
      };
    const { error } = await db.rpc("save_brand", {
      p_data: p.data,
      p_status: status,
      p_reviewed: reviewed,
      p_revision: Number(val(fd, "revision")),
    });
    if (error)
      return {
        error:
          error.code === "23505"
            ? "A profile already uses this name or URL."
            : error.message,
      };
  } catch (e) {
    return failure(e);
  }
  revalidateTag("public-catalogue", "max");
  revalidatePath("/", "layout");
  redirect("/admin/edit/" + slug + "?saved=1");
}
export async function importDrafts(
  _: FormResult,
  fd: FormData,
): Promise<FormResult> {
  try {
    const db = await adminDb();
    const file = fd.get("file");
    const content =
      file instanceof File && file.size ? await file.text() : val(fd, "csv");
    if (content.length > 750000)
      return { error: "Use a CSV smaller than 750 KB." };
    const parsed = readDrafts(content, await listBrands(true));
    if (parsed.errors.length) return { error: parsed.errors.join("\n") };
    const { data: inserted, error } = await db.rpc("import_brand_drafts", {
      p_rows: parsed.valid,
    });
    if (error) return { error: error.message };
    revalidatePath("/admin");
    return {
      success:
        inserted +
        (inserted === 1 ? " draft imported." : " drafts imported.") +
        " Open each draft to review its evidence and publish.",
    };
  } catch (e) {
    return failure(e);
  }
}
export async function submitReview(
  _: FormResult,
  fd: FormData,
): Promise<FormResult> {
  try {
    const parsed = z
      .object({
        p_slug: z.string().min(1),
        p_revision: z.coerce.number().int().positive(),
        p_kind: z.enum(["confirm", "correction", "removal"]),
        p_name: z.string().min(1).max(160),
        p_role: z.string().min(1).max(160),
        p_email: z.email().max(254),
        p_message: z.string().min(5).max(4000),
      })
      .safeParse(
        Object.fromEntries(
          ["slug", "kind", "name", "role", "email", "message", "revision"].map(
            (k) => ["p_" + k, val(fd, k)],
          ),
        ),
      );
    if (!parsed.success)
      return {
        error:
          "Enter a name, role, valid email and at least five characters of detail.",
      };
    const { error } = await publicDb().rpc("submit_brand_review", parsed.data);
    if (error)
      return {
        error:
          "The submission could not be saved. Reload the current profile and try again.",
      };
    return {
      success:
        "Review received. An editor will check your submission before making a public change.",
    };
  } catch (e) {
    return failure(e);
  }
}
export async function moderate(
  _: FormResult,
  fd: FormData,
): Promise<FormResult> {
  try {
    const db = await adminDb();
    const { error } = await db.rpc("moderate_review", {
      p_id: val(fd, "id"),
      p_action: val(fd, "decision"),
      p_note: val(fd, "note"),
      p_scope: val(fd, "scope") || null,
      p_date: val(fd, "date") || null,
    });
    if (error) return { error: error.message };
    revalidateTag("public-catalogue", "max");
  revalidatePath("/", "layout");
    return { success: "Decision saved." };
  } catch (e) {
    return failure(e);
  }
}
