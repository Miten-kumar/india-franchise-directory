"use server";
import { z } from "zod";
import { publicDb } from "@/lib/db";
import type { FormResult } from "@/app/actions";

export async function joinWaitlist(
  _: FormResult,
  form: FormData,
): Promise<FormResult> {
  const email = z
    .email()
    .max(254)
    .safeParse(
      String(form.get("email") ?? "")
        .trim()
        .toLowerCase(),
    );
  if (!email.success) return { error: "Enter a valid email address." };
  try {
    const { error } = await publicDb().rpc("join_booking_waitlist", {
      p_email: email.data,
    });
    if (!error) return { success: "You’re on the booking waitlist." };
  } catch {
    /* A temporary database outage can be retried from this form. */
  }
  return { error: "We couldn’t save your email. Please try again." };
}
