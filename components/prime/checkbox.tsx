import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import './checkbox.css';

/** Native checkbox with Prime sizing; labels retain the full clickable text area. */
export function PrimeCheckbox({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  return <input {...props} type="checkbox" data-slot="prime-checkbox" className={cn('mp-checkbox', className)} />;
}
