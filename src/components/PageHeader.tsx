import type { ReactNode } from "react";

type PageHeaderProps = {
  title: string;
  /** Small line above the title, like the date on Home. */
  caption?: string;
  /** One calm sentence under the title. */
  subtitle?: string;
  /** Buttons that sit on the right of the title. */
  children?: ReactNode;
};

/**
 * The big bold title at the top of a page. When it scrolls out of view the
 * top bar shows the same text in small type (see Shell), like iOS.
 */
export function PageHeader({ title, caption, subtitle, children }: PageHeaderProps) {
  return (
    <header className="large-title">
      {caption && <p className="large-title-caption">{caption}</p>}
      <div className="large-title-row">
        <h1>{title}</h1>
        {children && <div className="large-title-actions">{children}</div>}
      </div>
      {subtitle && <p className="large-title-sub">{subtitle}</p>}
    </header>
  );
}
