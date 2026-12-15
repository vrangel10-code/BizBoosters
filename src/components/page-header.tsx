/**
 * The top of every signed-in page.
 *
 * Each page used to build its own heading row, and each also carried its own
 * row of navigation links — "← Back", "Deck", "Card catalog" — which is most of
 * what made the pages feel cluttered and inconsistent. Navigation now lives in
 * the sidebar, so a header only says where you are and offers the one or two
 * actions that belong to this page.
 *
 * `eyebrow` is the room name on room pages: the context, smaller than the page
 * title, so "Deck" reads as "Enterprise 7B › Deck" without a breadcrumb trail.
 */
export default function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="page-header">
      <div className="page-header-text">
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1>{title}</h1>
        {description ? <p className="page-description">{description}</p> : null}
      </div>
      {actions ? <div className="page-header-actions">{actions}</div> : null}
    </header>
  );
}
