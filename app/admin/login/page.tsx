import { Login } from "@/components/forms";
import { connected } from "@/lib/db";
export default function Page() {
  return (
    <div className="narrow">
      <h1>Admin sign-in</h1>
      <p className="page-intro">
        Sign in with your editorial account to manage profiles and brand
        reviews.
      </p>
      {connected ? (
        <Login />
      ) : (
        <div className="notice top-space">
          The public research catalogue is available. Connect Supabase using the
          project README to enable the editorial dashboard.
        </div>
      )}
    </div>
  );
}
