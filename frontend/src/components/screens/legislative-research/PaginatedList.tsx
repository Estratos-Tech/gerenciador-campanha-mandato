'use client';
import { useState, type ReactNode } from 'react';
import { SpatialPagination } from '@/components/ui/SpatialPagination';

export function Pagination({ page, pages, total, label, onChange }: {
  page: number; pages: number; total: number; label: string; onChange: (page: number) => void;
}) {
  if (pages <= 1) return null;
  return <SpatialPagination label={label} page={page} pages={pages} total={total} onPageChange={onChange} className="legislative-pagination mt-4" />;
}

export function PaginatedList<T>({ items, label, children, pageSize = 10 }: {
  items: T[]; label: string; pageSize?: number; children: (items: T[], offset: number) => ReactNode;
}) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(page, pages);
  const offset = (currentPage - 1) * pageSize;
  return <div className="min-w-0">
    {children(items.slice(offset, offset + pageSize), offset)}
    <Pagination label={label} page={currentPage} pages={pages} total={items.length} onChange={setPage} />
  </div>;
}
