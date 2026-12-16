import "./AmendmentLegacyCard.css";
export function LegacyCardSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <article className="amendment-card amendment-card-skeleton" aria-hidden="true">
      <div className="amendment-main">
        <div className="amendment-top">
          <div className="skeleton-copy">
            <span className="loading-skeleton line eyebrow-line" style={{ height: 12, width: "25%" }} />
            <span
              className="loading-skeleton line title-line"
              style={{ height: 24, width: "60%", marginTop: 12 }}
            />
            <span
              className="loading-skeleton line meta-line"
              style={{ height: 16, width: "80%", marginTop: 12 }}
            />
          </div>
          <div className="amendment-values">
            {Array.from({ length: compact ? 3 : 6 }, (_, i) => (
              <span key={i} className="loading-skeleton skeleton-value" style={{ height: 42, width: 100 }} />
            ))}
          </div>
        </div>
        <span
          className="loading-skeleton line narrative-line"
          style={{ height: 16, width: "85%", marginTop: 16 }}
        />
        <span
          className="loading-skeleton line narrative-line short"
          style={{ height: 16, width: "50%", marginTop: 8 }}
        />
      </div>
      <div className="amendment-details skeleton-details">
        <span className="loading-skeleton line detail-line" style={{ height: 20, width: "60%", margin: 20 }} />
      </div>
    </article>
  );
}
