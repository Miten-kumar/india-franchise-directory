"use server";
import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminDb, sessionDb } from "@/lib/db";
import type { FormResult } from "@/app/actions";

const evidenceUrl = z.url({ protocol: /^https?$/ }).max(1000);
const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(100);
const fields = [
  "description",
  "investment",
  "models",
  "outlets",
  "territories",
  "contact",
  "application",
  "logo",
  "support",
] as const;
const genericError = {
  error: "We couldn’t save this request. Check your access and try again.",
};

export async function signIn(
  _: FormResult,
  form: FormData,
): Promise<FormResult> {
  const input = z
    .object({
      email: z.email().max(254),
      password: z.string().min(1).max(1024),
    })
    .safeParse(Object.fromEntries(form));
  if (!input.success)
    return { error: "Enter your account email and password." };
  try {
    const db = await sessionDb();
    const { error } = await db.auth.signInWithPassword(input.data);
    if (error) return { error: "Sign-in failed. Check your account details." };
  } catch {
    return { error: "Sign-in is temporarily unavailable." };
  }
  redirect("/owner");
}

export async function signOut() {
  await (await sessionDb()).auth.signOut();
  redirect("/owner/login");
}

export async function submitClaim(
  _: FormResult,
  form: FormData,
): Promise<FormResult> {
  const input = z
    .object({
      slug,
      legal: z.string().trim().min(2).max(200),
      evidence: z.string().trim().min(10).max(3000),
    })
    .safeParse(Object.fromEntries(form));
  if (!input.success)
    return { error: "Check the brand, legal name and evidence." };
  try {
    const db = await sessionDb();
    const { error } = await db.rpc("submit_owner_claim", {
      p_slug: input.data.slug,
      p_legal: input.data.legal,
      p_evidence: input.data.evidence,
    });
    if (error) return genericError;
  } catch {
    return genericError;
  }
  revalidatePath("/owner");
  return { success: "Your claim is with the editorial team." };
}

export async function submitUpdate(
  _: FormResult,
  form: FormData,
): Promise<FormResult> {
  const input = z
    .object({
      slug,
      field: z.enum(fields),
      proposed: z.string().trim().min(5).max(4000),
      evidence: evidenceUrl,
    })
    .safeParse(Object.fromEntries(form));
  if (!input.success)
    return {
      error: "Provide a proposed change and an official evidence link.",
    };
  try {
    const db = await sessionDb();
    const { error } = await db.rpc("submit_owner_update", {
      p_slug: input.data.slug,
      p_field: input.data.field,
      p_proposed: input.data.proposed,
      p_evidence: input.data.evidence,
    });
    if (error) return genericError;
  } catch {
    return genericError;
  }
  revalidatePath("/owner");
  return { success: "Your proposed change is with the editorial team." };
}

export async function uploadLogo(
  _: FormResult,
  form: FormData,
): Promise<FormResult> {
  const input = z
    .object({
      slug,
      evidence: evidenceUrl,
      proposed: z.string().trim().min(10).max(4000),
    })
    .safeParse(Object.fromEntries(form));
  const file = form.get("file");
  if (
    !input.success ||
    !(file instanceof File) ||
    !file.size ||
    file.size > 524288
  ) {
    return {
      error: "Provide the authority source and an image of 512 KB or less.",
    };
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  const extension =
    file.type === "image/png" &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      ? "png"
      : file.type === "image/jpeg" &&
          bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
        ? "jpg"
        : file.type === "image/webp" &&
            bytes.toString("ascii", 0, 4) === "RIFF" &&
            bytes.toString("ascii", 8, 12) === "WEBP"
          ? "webp"
          : null;
  if (!extension) return { error: "Choose a PNG, JPG or WebP logo." };
  try {
    const db = await sessionDb();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return genericError;
    const key = [input.data.slug, user.id, randomUUID() + "." + extension].join(
      "/",
    );
    const bucket = db.storage.from("brand-owner-logo-review");
    const uploaded = await bucket.upload(key, bytes, {
      contentType: file.type,
      cacheControl: "0",
      upsert: false,
    });
    if (uploaded.error) return genericError;
    const { error } = await db.rpc("submit_owner_logo", {
      p_slug: input.data.slug,
      p_proposed: input.data.proposed,
      p_evidence: input.data.evidence,
      p_asset: key,
    });
    if (error) {
      await bucket.remove([key]);
      return genericError;
    }
  } catch {
    return genericError;
  }
  revalidatePath("/owner");
  return {
    success: "Your logo and authorization are with the editorial team.",
  };
}

export async function reviewRequest(
  _: FormResult,
  form: FormData,
): Promise<FormResult> {
  const input = z
    .object({
      id: z.uuid(),
      kind: z.enum(["claim", "update"]),
      note: z.string().trim().min(10).max(3000),
      decision: z.enum(["approve", "decline"]),
      source: z.string().optional(),
    })
    .safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "Document your review decision." };
  const approve = input.data.decision === "approve";
  const common = {
    p_id: input.data.id,
    p_approve: approve,
    p_note: input.data.note,
  };
  if (
    input.data.kind === "claim" &&
    approve &&
    !evidenceUrl.safeParse(input.data.source).success
  )
    return {
      error:
        "An approved claim needs an independently verified authority source.",
    };
  try {
    const db = await adminDb();
    const { error } =
      input.data.kind === "claim"
        ? await db.rpc("review_owner_claim", {
            ...common,
            p_source: input.data.source || null,
          })
        : await db.rpc("review_owner_update", common);
    if (error)
      return {
        error:
          "This request could not be reviewed. Check your role, the organization and the profile revision.",
      };
  } catch {
    return genericError;
  }
  revalidatePath("/admin/owners");
  return { success: "Review decision saved." };
}
