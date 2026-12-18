'use client';
import { useState, type ReactNode } from 'react';

export function Pagination({ page, pages, total, label, onChange }: {
  page: number; pages: number; total: number; label: string; onChange: (page: number) => void;
}) {
  if (pages <= 1) return null;
  const button = 'legislative-button min-h-11 rounded-md border border-light-outline-variant bg-light-surface px-4 py-2 text-label-sm text-light-on-surface transition-colors hover:bg-light-surface-variant focus-visible:outline-2 focus-visible:outline-light-primary disabled:cursor-not-allowed disabled:opacity-50 dark:border-dark-outline-variant dark:bg-dark-surface dark:text-dark-on-surface dark:hover:bg-dark-surface-variant dark:focus-visible:outline-dark-primary motion-reduce:transition-none';
  return <nav aria-label={label} className="legislative-pagination mt-4 flex flex-wrap items-center justify-between gap-3">
    <button type="button" className={button} disabled={page <= 1} onClick={() => onChange(page - 1)}>Anterior</button>
    <span aria-live="polite" className="order-first w-full text-center text-label-sm tabular-nums sm:order-none sm:w-auto">Página {page} de {pages} · {total} registros</span>
    <button type="button" className={button} disabled={page >= pages} onClick={() => onChange(page + 1)}>Próxima</button>
  </nav>;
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
