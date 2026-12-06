import Link from "next/link";
import { redirect } from "next/navigation";
import { connected, sessionDb } from "@/lib/db";
import {
  ClaimForm,
  OwnerLogoForm,
  OwnerUpdateForm,
} from "@/components/owner-forms";
import { signOut } from "./actions";

export const dynamic = "force-dynamic";
export default async function Page() {
  if (!connected) redirect("/owner/login");
  const db = await sessionDb();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) redirect("/owner/login");
  const [brands, claims, updates, flag] = await Promise.all([
    db.from("franchisor_brands").select("brand_slug").order("brand_slug"),
    db
      .from("brand_owner_claims")
      .select("id,brand_slug,status,decision_note")
      .eq("requester", user.id)
      .order("made_at", { ascending: false })
      .limit(50),
    db
      .from("brand_owner_updates")
      .select("id,brand_slug,field,status,decision_note")
      .order("made_at", { ascending: false })
      .limit(50),
    db.rpc("brand_claims_open"),
  ]);
  return (
    <>
      <div className="row">
        <h1>Brand owner portal</h1>
        <form action={signOut}>
          <button className="btn secondary">Sign out</button>
        </form>
      </div>
      <p className="page-intro">
        Request changes to approved brand profiles and track editorial review.
      </p>
      {[brands, claims, updates, flag].some((result) => result.error) && (
        <p className="notice error">
          Some portal data is unavailable. Try again later.
        </p>
      )}
      <div className="calculator-grid">
        <div className="stack">
          {brands.data?.length ? (
            <OwnerUpdateForm brands={brands.data} />
          ) : (
            <div className="panel">
              <h2>No brands assigned</h2>
              <Link className="inline-link" href="/booking?interest=owner">
                Join the owner waitlist
              </Link>
            </div>
          )}
          {!!brands.data?.length && <OwnerLogoForm brands={brands.data} />}
          {flag.data === true && <ClaimForm />}
        </div>
        <section className="panel stack">
          <h2>Submitted requests</h2>
          {!claims.data?.length && !updates.data?.length && (
            <p>No submitted requests yet.</p>
          )}
          {[...(claims.data || []), ...(updates.data || [])].map((row) => (
            <div key={row.id}>
              <b>{row.brand_slug}</b> ·{" "}
              {"field" in row ? row.field : "Ownership claim"} · {row.status}
              {row.decision_note && <p>{row.decision_note}</p>}
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
