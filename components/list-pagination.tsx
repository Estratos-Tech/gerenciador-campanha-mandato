'use client';

import { Button } from '@/components/ui/button';
import '@/app/biblioteca-2.css';

export const DEFAULT_PAGE_SIZE = 10;

export function ListPagination({
  page,
  pageSize = DEFAULT_PAGE_SIZE,
  total,
  label = 'itens',
  disabled = false,
  onPageChange,
}: {
  page: number;
  pageSize?: number;
  total: number;
  label?: string;
  disabled?: boolean;
  onPageChange: (page: number) => void;
}) {
  if (!total) return null;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(page, 1), pageCount);
  const first = (current - 1) * pageSize + 1;
  const last = Math.min(current * pageSize, total);

  return (
    <nav aria-label={`Paginação de ${label}`} className="b2 flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
      <p>
        Exibindo {first}–{last} de {total} {label} · Página {current} de {pageCount}
      </p>
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" disabled={disabled || current === 1} onClick={() => onPageChange(current - 1)}>
          Anterior
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={disabled || current === pageCount} onClick={() => onPageChange(current + 1)}>
          Próxima
        </Button>
      </div>
    </nav>
  );
}
