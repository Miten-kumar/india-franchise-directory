export default function DiscoveryLoading() {
  return (
    <div className="container page discovery-loading" aria-busy="true">
      <p role="status">Loading franchises…</p>
      <div className="discovery-loading-grid" aria-hidden="true">
        <div />
        <div />
        <div />
      </div>
    </div>
  );
}
