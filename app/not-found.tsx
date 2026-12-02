import Link from "next/link";
export default function NotFound() {
  return (
    <div className="container page">
      <h1>Page unavailable</h1>
      <p>This profile or collection may have moved or been unpublished.</p>
      <Link className="btn top-space" href="/directory">
        Browse directory
      </Link>
    </div>
  );
}
