import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** The caller explicitly supplies domain meaning; color never determines the label. */
export function SemanticBadge({ tone = 'neutral', children, icon }: { tone?: 'neutral' | 'info' | 'success' | 'warning' | 'critical'; children: ReactNode; icon?: ReactNode }) {
  return <span className="b2-badge" data-tone={tone}>{icon && <span aria-hidden="true">{icon}</span>}{children}</span>;
}

export function EntityCard({ title, status, facts, actions, children }: { title: ReactNode; status?: ReactNode; facts?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return <article className="b2-surface b2-entity"><header><h3>{title}</h3>{status}</header>{facts}{children}{actions && <footer>{actions}</footer>}</article>;
}

export function Collection({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('b2-collection', className)} {...props} />;
}

/** The domain supplies both its renderer and equivalent accessible data. */
export function ChartFrame({ title, titleId, headingLevel = 3, className, description, legend, children, data }: { title: string; titleId?: string; headingLevel?: 2 | 3; className?: string; description: ReactNode; legend: ReactNode; children: ReactNode; data: ReactNode }) {
  const generatedId = useId();
  const id = titleId || generatedId;
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return <figure className={cn('b2-chart', className)} aria-labelledby={id}><figcaption><Heading id={id}>{title}</Heading><div className="b2-helper">{description}</div></figcaption><div>{children}</div><div className="b2-helper">{legend}</div><details className="b2-disclosure"><summary>Consultar dados em texto</summary><div className="b2-disclosure-body">{data}</div></details></figure>;
}
