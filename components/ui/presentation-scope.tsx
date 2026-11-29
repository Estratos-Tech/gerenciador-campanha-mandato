import { createContext, useContext, type ComponentProps } from 'react';
import { cn } from '@/lib/utils';

const PresentationContext = createContext(false);

/** Visual adoption is explicit at the page boundary and follows React portals. */
export function PresentationScope({ className, ...props }: ComponentProps<'div'>) {
  return <PresentationContext.Provider value={true}><div className={cn('b2 b2-page', className)} {...props} /></PresentationContext.Provider>;
}

export function usePresentationScope() {
  return useContext(PresentationContext) ? 'b2 b2-adopted-overlay' : undefined;
}
