/**
 * Shown in the content area while a signed-in page loads.
 *
 * It lives inside the sidebar layout on purpose. The only loading screen used to
 * be the root one, which sits above this layout — so every click between pages
 * would have replaced the whole app, sidebar included, with "Loading…". Here the
 * sidebar stays put and only the page shows a placeholder in its own shape.
 */
export default function Loading() {
  return (
    <div className="skeleton-page" aria-busy="true">
      <p className="visually-hidden" role="status">
        Loading…
      </p>
      <div className="skeleton skeleton-eyebrow" />
      <div className="skeleton skeleton-title" />
      <div className="skeleton skeleton-line" />
      <div className="skeleton-grid">
        <div className="skeleton skeleton-block" />
        <div className="skeleton skeleton-block" />
        <div className="skeleton skeleton-block" />
      </div>
      <div className="skeleton skeleton-panel" />
    </div>
  );
}
