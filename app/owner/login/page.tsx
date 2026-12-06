import Link from "next/link";
import { OwnerLogin } from "@/components/owner-forms";

export default function Page() {
  return (
    <>
      <h1>Brand owner sign-in</h1>
      <p className="page-intro">
        Use your invited account to manage approved franchise profiles.{" "}
        <Link className="inline-link" href="/booking?interest=owner">
          Join the brand owner waitlist
        </Link>
      </p>
      <OwnerLogin />
    </>
  );
}
