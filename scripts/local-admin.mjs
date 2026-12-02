import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (
  !url ||
  !["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname) ||
  process.env.VERCEL
) {
  throw Error(
    "This command provisions editors only on a local Supabase project.",
  );
}
const email = process.argv[2] || "editor@atlas.example.test";
const password = randomBytes(24).toString("base64url");
const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const { data, error } = await db.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
});
if (error) throw Error(error.message);
const membership = await db
  .from("directory_admins")
  .insert({ user_id: data.user.id });
if (membership.error) {
  await db.auth.admin.deleteUser(data.user.id);
  throw Error(membership.error.message);
}
console.log("Local editor created. Keep these credentials for /admin.");
console.log("Email:", email);
console.log("Password:", password);
