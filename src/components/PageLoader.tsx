/** Lightweight placeholder shown while a page's code downloads. */
export function PageLoader() {
  return (
    <div className="page-loader" role="status" aria-live="polite">
      <div className="boot-spinner" aria-hidden="true" />
      <span className="boot-label">Loading…</span>
    </div>
  );
}
