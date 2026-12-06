import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
export async function proxy(request: NextRequest) {
  let res = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (url && key) {
    const db = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (items) => {
          items.forEach((i) => request.cookies.set(i.name, i.value));
          res = NextResponse.next({ request });
          items.forEach((i) => res.cookies.set(i.name, i.value, i.options));
        },
      },
    });
    await db.auth.getUser();
  }
  return res;
}
export const config = { matcher: ["/admin/:path*", "/owner/:path*"] };
