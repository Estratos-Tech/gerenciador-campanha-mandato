import type { HTMLAttributes, ReactNode } from "react";

type DashboardBannerProps = {
  titleId: string;
  eyebrow: ReactNode;
  title: ReactNode;
  description: ReactNode;
  status?: ReactNode;
  visual?: ReactNode;
  className?: string;
};

/** Shared visual shell for the dashboard and the tracking page. */
export function AmendmentsDashboardBanner({
  titleId,
  eyebrow,
  title,
  description,
  status,
  visual,
  className = "",
}: DashboardBannerProps) {
  return (
    <section className={`hero ${className}`.trim()} aria-labelledby={titleId}>
      <div className="hero-copy">
        <p className="eyebrow">{eyebrow}</p>
        <h1 id={titleId}>{title}</h1>
        <p>{description}</p>
        {status && <div className="hero-status">{status}</div>}
      </div>
      {visual}
    </section>
  );
}

export function AmendmentsSectionContainer({
  children,
  className = "",
  ...props
}: { children: ReactNode; className?: string } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`amendments-section-container ${className}`.trim()} {...props}>
      {children}
    </div>
  );
}
