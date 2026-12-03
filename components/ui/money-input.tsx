import * as React from 'react';

import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';

function MoneyInput({ className, ...props }: React.ComponentProps<typeof Input>) {
  return (
    <span data-slot="money-field" className="relative block min-w-0">
      <span aria-hidden="true" className="mandate-money-prefix pointer-events-none absolute left-3 top-1/2 z-10 hidden -translate-y-1/2 text-xs">R$</span>
      <Input inputMode="decimal" className={cn('mandate-money-input tabular-nums', className)} {...props} />
      <span aria-hidden="true" className="mandate-money-suffix pointer-events-none absolute right-3 top-1/2 z-10 hidden -translate-y-1/2 text-[11px] font-semibold">BRL</span>
    </span>
  );
}

export { MoneyInput };
