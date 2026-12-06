"use server";
import type { FormResult } from "@/app/actions";
import { contactSchema, waitlistSchema } from "@/lib/intake";
import { clientBucket, requestDigest, writeDb } from "@/lib/write-db";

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
