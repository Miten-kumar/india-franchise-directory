"use server";
import type { FormResult } from "@/app/actions";
import {
  brandListingSchema,
  contactSchema,
  submissionImageMaxBytes,
  submissionImageTypes,
  waitlistSchema,
} from "@/lib/intake";
import { clientBucket, requestDigest, writeDb } from "@/lib/write-db";

const extension: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};
async function uploadSubmissionImage(file: File, folder: string, name: string) {
  if (!submissionImageTypes.includes(file.type) || file.size === 0) return null;
  if (file.size > submissionImageMaxBytes) throw new Error("file_too_large");
  const path = folder + "/" + name + "." + extension[file.type];
  const { error } = await writeDb()
    .storage.from("brand-submission-images")
    .upload(path, Buffer.from(await file.arrayBuffer()), {
      contentType: file.type,
      upsert: false,
    });
  if (error) throw error;
  return path;
}

async function submit(
  kind: "contact" | "waitlist",
  form: FormData,
): Promise<FormResult> {
  const message =
    kind === "contact"
      ? "Your enquiry has been saved."
      : "You’re on the waitlist.";
  if (form.get("company_website")) return { success: message };
  const input = Object.fromEntries(form.entries());
  const result = (
    kind === "contact" ? contactSchema : waitlistSchema
  ).safeParse(input);
  if (!result.success) {
    return { error: "Check your details and fill in the required fields." };
  }
  try {
    const { data, error } = await writeDb().rpc("receive_public_submission", {
      p_kind: kind,
      p_fields: result.data,
      p_client: await clientBucket(),
      p_sender: requestDigest("sender:" + result.data.email),
    });
    if (error) {
      console.error("intake_write_failed", { kind, code: error.code });
      return { error: "We couldn’t save your submission. Please try again." };
    }
    if (!data)
      return { error: "Too many submissions. Please try again in 15 minutes." };
    return { success: message };
  } catch {
    return { error: "We couldn’t save your submission. Please try again." };
  }
}

export async function sendEnquiry(_: FormResult, form: FormData) {
  return submit("contact", form);
}
export async function joinInterest(_: FormResult, form: FormData) {
  return submit("waitlist", form);
}

export async function submitBrandListing(
  _: FormResult,
  form: FormData,
): Promise<FormResult> {
  if (form.get("company_website")) return { success: "Submitted for review." };
  const input = Object.fromEntries(
    [...form.entries()].filter(([key]) => key !== "logo" && key !== "cover"),
  );
  const result = brandListingSchema.safeParse(input);
  if (!result.success) {
    return { error: "Check your details and fill in the required fields." };
  }
  const logo = form.get("logo");
  const cover = form.get("cover");
  const id = crypto.randomUUID();
  try {
    const logoPath =
      logo instanceof File ? await uploadSubmissionImage(logo, id, "logo") : null;
    const coverPath =
      cover instanceof File
        ? await uploadSubmissionImage(cover, id, "cover")
        : null;
    const { data, error } = await writeDb().rpc("submit_brand_listing", {
      p_fields: result.data,
      p_client: await clientBucket(),
      p_sender: requestDigest("brand:" + result.data.email),
      p_logo_path: logoPath,
      p_cover_path: coverPath,
    });
    if (error) {
      console.error("brand_listing_write_failed", { code: error.code });
      return { error: "We couldn’t save your submission. Please try again." };
    }
    if (!data)
      return { error: "Too many submissions. Please try again in 15 minutes." };
    return { success: "Submitted for review." };
  } catch (err) {
    if (err instanceof Error && err.message === "file_too_large")
      return { error: "Logo and cover images must each be under 1.5 MB." };
    console.error("brand_listing_upload_failed", err);
    return { error: "We couldn’t save your submission. Please try again." };
  }
}
