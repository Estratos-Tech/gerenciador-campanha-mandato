"use client";
import { SpatialPagination } from "@/components/ui/SpatialPagination";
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
  return <SpatialPagination
    label={label}
    page={page}
    onPageChange={nextPage => nextPage < page ? previous() : next()}
    previousDisabled={page === 1}
    nextDisabled={!hasMore}
    pending={busy}
    className="legislative-pagination mt-4"
  />;
}
