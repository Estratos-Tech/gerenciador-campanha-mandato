"use client";
import { actionClass } from "./legislative-client";
export function ServerPagination({
  page,
  hasMore,
  busy,
  previous,
  next,
  label,
}: {
  page: number;
  hasMore: boolean;
  busy: boolean;
  previous: () => void;
  next: () => void;
  label: string;
}) {
  if (page === 1 && !hasMore) return null;
  return (
    <nav aria-label={label} className="legislative-pagination mt-4 flex flex-wrap items-center justify-between gap-3">
      <button
        type="button"
        className={actionClass}
        disabled={busy || page === 1}
        onClick={previous}
      >
        Anterior
      </button>
      <span aria-live="polite" className="text-label-sm tabular-nums">
        Página {page}
      </span>
      <button type="button" className={actionClass} disabled={busy || !hasMore} onClick={next}>
        Próxima
      </button>
    </nav>
  );
}
