"use client";
import { SpatialButton } from "@/design-system";

import type { ReactNode } from "react";

type SpatialPaginationProps = {
  label: string;
  page: number;
  pages?: number;
  total?: number;
  summary?: ReactNode;
  onPageChange: (page: number) => void;
  previousDisabled?: boolean;
  nextDisabled?: boolean;
  pending?: boolean;
  previousLabel?: string;
  nextLabel?: string;
  className?: string;
};

const buttonClass =
  "inline-flex min-h-8 items-center justify-center rounded-sm border border-light-outline-variant bg-light-surface px-2.5 py-1 text-label-sm text-light-on-surface transition-colors hover:bg-light-surface-variant focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary disabled:cursor-not-allowed disabled:opacity-45 dark:border-dark-outline-variant dark:bg-dark-surface dark:text-dark-on-surface dark:hover:bg-dark-surface-variant dark:focus-visible:outline-dark-primary motion-reduce:transition-none";
const activeClass =
  "inline-flex min-h-8 items-center justify-center rounded-sm prime-gradient px-2.5 py-1 text-label-sm text-light-on-primary tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary motion-reduce:transition-none";

function pageItems(page: number, pages: number): Array<number | "ellipsis-start" | "ellipsis-end"> {
  if (pages <= 5) return Array.from({ length: pages }, (_, index) => index + 1);
  const values: Array<number | "ellipsis-start" | "ellipsis-end"> = [1];
  const start = Math.max(2, Math.min(page - 1, pages - 3));
  const end = Math.min(pages - 1, Math.max(page + 1, 4));
  if (start > 2) values.push("ellipsis-start");
  for (let current = start; current <= end; current += 1) values.push(current);
  if (end < pages - 1) values.push("ellipsis-end");
  values.push(pages);
  return values;
}

export function SpatialPagination({
  label,
  page,
  pages,
  total,
  summary,
  onPageChange,
  previousDisabled,
  nextDisabled,
  pending = false,
  previousLabel = "Anterior",
  nextLabel = "Próxima",
  className = "",
}: SpatialPaginationProps) {
  const totalPages = pages ? Math.max(1, pages) : undefined;
  const canShowPageNumbers = totalPages !== undefined && totalPages > 1;
  const previousIsDisabled = pending || previousDisabled || page <= 1;
  const nextIsDisabled = pending || nextDisabled || (totalPages !== undefined && page >= totalPages);
  const defaultSummary = totalPages
    ? `Página ${page} de ${totalPages}${total === undefined ? "" : ` · ${total} registros`}`
    : `Página ${page}`;

  return (
    <nav aria-label={label} className={`spatial-pagination flex flex-wrap items-center justify-between gap-3 ${className}`}>
      <span aria-live="polite" className="text-body-sm tabular-nums">
        {summary ?? defaultSummary}
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        <SpatialButton variant="outline" size="sm" type="button" className={buttonClass} disabled={previousIsDisabled} onClick={() => onPageChange(page - 1)}>
          {previousLabel}
        </SpatialButton>
        {canShowPageNumbers && pageItems(page, totalPages).map((item) =>
          typeof item === "string" ? (
            <span key={item} aria-hidden="true" className="px-1 text-label-sm text-light-outline dark:text-dark-outline">…</span>
          ) : (
            <SpatialButton variant="outline" size="sm"
              key={item}
              type="button"
              className={item === page ? activeClass : buttonClass}
              aria-current={item === page ? "page" : undefined}
              aria-label={`Ir para a página ${item}`}
              onClick={() => onPageChange(item)}
              disabled={pending}
            >
              {item}
            </SpatialButton>
          ),
        )}
        <SpatialButton variant="outline" size="sm" type="button" className={buttonClass} disabled={nextIsDisabled} onClick={() => onPageChange(page + 1)}>
          {nextLabel}
        </SpatialButton>
      </div>
    </nav>
  );
}
