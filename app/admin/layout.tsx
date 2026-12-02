export const metadata = {
  robots: { index: false, follow: false },
  title: "Editorial dashboard",
};
export const dynamic = "force-dynamic";
export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className="container page">{children}</div>;
}
